import { MASK_EDGE, MAX_MASKS } from "./masks";
import type { Mask, Stroke } from "./masks";

interface LayerState {
  id: string;
  strokes: Stroke[];
}

/** One soft round dab of the brush. */
function dab(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  feather: number,
  flow: number,
  erase: boolean,
): void {
  ctx.globalCompositeOperation = erase ? "destination-out" : "source-over";
  const alpha = Math.min(1, Math.max(0.04, flow / 100)) * 0.5;
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, `rgba(255,255,255,${alpha})`);
  gradient.addColorStop(
    Math.max(0, 1 - feather / 100),
    `rgba(255,255,255,${alpha})`,
  );
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

/** Paints a stroke from its `from`-th point onwards (0 paints all of it). */
function paintStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  from: number,
  width: number,
  height: number,
): void {
  const count = stroke.points.length / 2;
  if (count === 0) return;
  const radius = Math.max(1, stroke.size * Math.max(width, height));
  const step = Math.max(1, radius * 0.2);
  const at = (n: number): [number, number] => [
    stroke.points[n * 2] * width,
    stroke.points[n * 2 + 1] * height,
  ];

  if (from <= 0) {
    const [x, y] = at(0);
    dab(ctx, x, y, radius, stroke.feather, stroke.flow, stroke.erase);
  }
  for (let n = Math.max(1, from); n < count; n++) {
    const [x0, y0] = at(n - 1);
    const [x1, y1] = at(n);
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      dab(
        ctx,
        x0 + (x1 - x0) * t,
        y0 + (y1 - y0) * t,
        radius,
        stroke.feather,
        stroke.flow,
        stroke.erase,
      );
    }
  }
}

/** True if `next` is `previous` with more points on the last stroke and/or more strokes after it. */
function isExtension(previous: Stroke[], next: Stroke[]): boolean {
  if (next.length < previous.length) return false;
  for (let i = 0; i < previous.length; i++) {
    const a = previous[i];
    const b = next[i];
    if (a === b) continue;
    const last = i === previous.length - 1;
    if (
      !last ||
      a.id !== b.id ||
      a.erase !== b.erase ||
      a.size !== b.size ||
      a.feather !== b.feather ||
      a.flow !== b.flow
    ) {
      return false;
    }
    if (b.points.length < a.points.length) return false;
  }
  return true;
}

/** The painted brush masks, one layer each, kept on the graphics card as a texture array. */
export class MaskTextures {
  readonly texture: WebGLTexture;
  private readonly gl: WebGL2RenderingContext;
  private readonly width: number;
  private readonly height: number;
  private readonly contexts: Array<CanvasRenderingContext2D | undefined> = [];
  private readonly state: Array<LayerState | null> = [];

  constructor(
    gl: WebGL2RenderingContext,
    photoWidth: number,
    photoHeight: number,
  ) {
    this.gl = gl;
    const aspect = photoWidth / photoHeight;
    this.width = Math.max(
      2,
      Math.round(aspect >= 1 ? MASK_EDGE : MASK_EDGE * aspect),
    );
    this.height = Math.max(
      2,
      Math.round(aspect >= 1 ? MASK_EDGE / aspect : MASK_EDGE),
    );

    const texture = gl.createTexture();
    if (!texture) throw new Error("Could not create a graphics texture.");
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texStorage3D(
      gl.TEXTURE_2D_ARRAY,
      1,
      gl.R8,
      this.width,
      this.height,
      MAX_MASKS,
    );
    this.texture = texture;
  }

  private contextFor(layer: number): CanvasRenderingContext2D {
    const existing = this.contexts[layer];
    if (existing) return existing;
    const canvas = document.createElement("canvas");
    canvas.width = this.width;
    canvas.height = this.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("This browser can't paint masks.");
    this.contexts[layer] = context;
    return context;
  }

  private upload(layer: number): void {
    const { gl } = this;
    const image = this.contextFor(layer).getImageData(
      0,
      0,
      this.width,
      this.height,
    ).data;
    const coverage = new Uint8Array(this.width * this.height);
    for (let i = 0, j = 3; i < coverage.length; i++, j += 4)
      coverage[i] = image[j];
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage3D(
      gl.TEXTURE_2D_ARRAY,
      0,
      0,
      0,
      layer,
      this.width,
      this.height,
      1,
      gl.RED,
      gl.UNSIGNED_BYTE,
      coverage,
    );
  }

  /** Brings the graphics card up to date with the visible masks. Layer N holds the N-th mask. */
  sync(masks: Mask[]): void {
    masks.forEach((mask, layer) => {
      if (mask.kind !== "brush") {
        this.state[layer] = null;
        return;
      }
      const previous = this.state[layer] ?? null;
      if (
        previous &&
        previous.id === mask.id &&
        previous.strokes === mask.strokes
      )
        return;

      const ctx = this.contextFor(layer);
      if (
        previous &&
        previous.id === mask.id &&
        isExtension(previous.strokes, mask.strokes)
      ) {
        // painting: only the new part of the stroke needs drawing
        mask.strokes.forEach((stroke, i) => {
          const before = previous.strokes[i];
          if (before === stroke) return;
          paintStroke(
            ctx,
            stroke,
            before ? before.points.length / 2 : 0,
            this.width,
            this.height,
          );
        });
      } else {
        ctx.globalCompositeOperation = "source-over";
        ctx.clearRect(0, 0, this.width, this.height);
        for (const stroke of mask.strokes)
          paintStroke(ctx, stroke, 0, this.width, this.height);
      }
      this.state[layer] = { id: mask.id, strokes: mask.strokes };
      this.upload(layer);
    });
  }

  dispose(): void {
    this.gl.deleteTexture(this.texture);
  }
}
