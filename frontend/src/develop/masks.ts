export type MaskKind = "linear" | "radial" | "brush" | "range";

export const MAX_MASKS = 6;
export const MAX_STROKES = 80;
export const MAX_BRUSH_POINTS = 3000;
/** The long edge, in pixels, of the picture a brush mask is painted on. */
export const MASK_EDGE = 1024;

// Type aliases (not interfaces) so everything can be stored in the database's JSON column.
export type Stroke = {
  id: string;
  erase: boolean;
  /** Brush radius as a fraction of the photo's long edge. */
  size: number;
  /** 0 (hard edge) to 100 (very soft). */
  feather: number;
  /** 1 to 100: how quickly the brush builds up. */
  flow: number;
  /** x, y, x, y, ... as fractions (0 to 1) of the original photo's width and height. */
  points: number[];
};

export type MaskGeometry = {
  /** Linear gradient: full effect at the start, none at the end. Fractions of the original photo. */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Radial gradient: centre, plus radii as fractions of the photo's height. */
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** Degrees. */
  angle: number;
};

export type MaskRange = {
  colorOn: boolean;
  /** The picked colour, 0 to 255 each. */
  r: number;
  g: number;
  b: number;
  tolerance: number;
  smooth: number;
  lumaOn: boolean;
  lumaLow: number;
  lumaHigh: number;
  lumaSmooth: number;
};

export type MaskAdjust = {
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  temperature: number;
  tint: number;
  vibrance: number;
  saturation: number;
};

export type Mask = {
  id: string;
  name: string;
  kind: MaskKind;
  visible: boolean;
  invert: boolean;
  density: number;
  feather: number;
  geo: MaskGeometry;
  strokes: Stroke[];
  range: MaskRange;
  adjust: MaskAdjust;
};

export type BrushOptions = {
  size: number;
  feather: number;
  flow: number;
  erase: boolean;
};

export const DEFAULT_BRUSH: BrushOptions = {
  size: 12,
  feather: 60,
  flow: 80,
  erase: false,
};

/** Brush size (1 to 100 on the slider) as a fraction of the photo's long edge. */
export const brushRadius = (size: number): number => 0.003 + (size / 100) * 0.2;

const KIND_LABELS: Record<MaskKind, string> = {
  linear: "Linear gradient",
  radial: "Radial gradient",
  brush: "Brush",
  range: "Color range",
};

const KINDS: MaskKind[] = ["linear", "radial", "brush", "range"];

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));
const clamp01 = (value: number): number => clamp(value, 0, 1);

export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto)
    return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const defaultAdjust = (): MaskAdjust => ({
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  temperature: 0,
  tint: 0,
  vibrance: 0,
  saturation: 0,
});

export const defaultRange = (): MaskRange => ({
  colorOn: false,
  r: 128,
  g: 128,
  b: 128,
  tolerance: 30,
  smooth: 50,
  lumaOn: false,
  lumaLow: 0,
  lumaHigh: 100,
  lumaSmooth: 30,
});

/** A new mask with sensible starting shapes, named after its kind and how many of that kind already exist. */
export function newMask(kind: MaskKind, existing: Mask[]): Mask {
  const count = existing.filter((mask) => mask.kind === kind).length;
  return {
    id: newId(),
    name: `${KIND_LABELS[kind]} ${count + 1}`,
    kind,
    visible: true,
    invert: false,
    density: 100,
    feather: 50,
    geo: {
      x1: 0.5,
      y1: 0.2,
      x2: 0.5,
      y2: 0.55,
      cx: 0.5,
      cy: 0.5,
      rx: 0.4,
      ry: 0.28,
      angle: 0,
    },
    strokes: [],
    range: { ...defaultRange(), colorOn: kind === "range" },
    adjust: defaultAdjust(),
  };
}

export const activeMasks = (masks: Mask[]): Mask[] =>
  masks.filter((mask) => mask.visible).slice(0, MAX_MASKS);

/* ---------- reading masks back from the database ---------- */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function read(
  source: Record<string, unknown>,
  key: string,
  fallback: number,
  low: number,
  high: number,
): number {
  const raw = source[key];
  return typeof raw === "number" && Number.isFinite(raw)
    ? clamp(raw, low, high)
    : fallback;
}

function normalizeStrokes(value: unknown): Stroke[] {
  const list: unknown[] = Array.isArray(value) ? value : [];
  const result: Stroke[] = [];
  let budget = MAX_BRUSH_POINTS;
  for (const item of list.slice(0, MAX_STROKES)) {
    if (!isRecord(item) || budget <= 0) continue;
    const raw: unknown[] = Array.isArray(item.points) ? item.points : [];
    const points: number[] = [];
    for (let i = 0; i + 1 < raw.length && budget > 0; i += 2) {
      const x = raw[i];
      const y = raw[i + 1];
      if (
        typeof x === "number" &&
        typeof y === "number" &&
        Number.isFinite(x) &&
        Number.isFinite(y)
      ) {
        points.push(clamp01(x), clamp01(y));
        budget--;
      }
    }
    if (points.length === 0) continue;
    result.push({
      id:
        typeof item.id === "string" && item.id !== ""
          ? item.id.slice(0, 64)
          : newId(),
      erase: item.erase === true,
      size: read(item, "size", 0.03, 0.002, 0.3),
      feather: read(item, "feather", 60, 0, 100),
      flow: read(item, "flow", 80, 1, 100),
      points,
    });
  }
  return result;
}

function normalizeMask(value: unknown): Mask | null {
  if (!isRecord(value)) return null;
  const kind = KINDS.find((item) => item === value.kind);
  if (!kind) return null;

  const geoSource = isRecord(value.geo) ? value.geo : {};
  const rangeSource = isRecord(value.range) ? value.range : {};
  const adjustSource = isRecord(value.adjust) ? value.adjust : {};

  return {
    id:
      typeof value.id === "string" && value.id !== ""
        ? value.id.slice(0, 64)
        : newId(),
    name:
      typeof value.name === "string"
        ? value.name.slice(0, 40)
        : KIND_LABELS[kind],
    kind,
    visible: value.visible !== false,
    invert: value.invert === true,
    density: read(value, "density", 100, 0, 100),
    feather: read(value, "feather", 50, 0, 100),
    geo: {
      x1: read(geoSource, "x1", 0.5, -1, 2),
      y1: read(geoSource, "y1", 0.2, -1, 2),
      x2: read(geoSource, "x2", 0.5, -1, 2),
      y2: read(geoSource, "y2", 0.55, -1, 2),
      cx: read(geoSource, "cx", 0.5, -1, 2),
      cy: read(geoSource, "cy", 0.5, -1, 2),
      rx: read(geoSource, "rx", 0.4, 0.02, 3),
      ry: read(geoSource, "ry", 0.28, 0.02, 3),
      angle: read(geoSource, "angle", 0, -180, 180),
    },
    strokes: normalizeStrokes(value.strokes),
    range: {
      colorOn: rangeSource.colorOn === true,
      r: Math.round(read(rangeSource, "r", 128, 0, 255)),
      g: Math.round(read(rangeSource, "g", 128, 0, 255)),
      b: Math.round(read(rangeSource, "b", 128, 0, 255)),
      tolerance: read(rangeSource, "tolerance", 30, 0, 100),
      smooth: read(rangeSource, "smooth", 50, 0, 100),
      lumaOn: rangeSource.lumaOn === true,
      lumaLow: read(rangeSource, "lumaLow", 0, 0, 100),
      lumaHigh: read(rangeSource, "lumaHigh", 100, 0, 100),
      lumaSmooth: read(rangeSource, "lumaSmooth", 30, 0, 100),
    },
    adjust: {
      exposure: read(adjustSource, "exposure", 0, -5, 5),
      contrast: read(adjustSource, "contrast", 0, -100, 100),
      highlights: read(adjustSource, "highlights", 0, -100, 100),
      shadows: read(adjustSource, "shadows", 0, -100, 100),
      temperature: read(adjustSource, "temperature", 0, -100, 100),
      tint: read(adjustSource, "tint", 0, -100, 100),
      vibrance: read(adjustSource, "vibrance", 0, -100, 100),
      saturation: read(adjustSource, "saturation", 0, -100, 100),
    },
  };
}

/** Turns whatever came out of the database into safe masks: bad entries dropped, numbers clamped, sizes capped. */
export function normalizeMasks(value: unknown): Mask[] {
  const list: unknown[] = Array.isArray(value) ? value : [];
  const result: Mask[] = [];
  for (const item of list.slice(0, MAX_MASKS)) {
    const mask = normalizeMask(item);
    if (mask) result.push(mask);
  }
  return result;
}

/* ---------- geometry helpers for drawing the handles ---------- */

type Point = [number, number];

/** A point on a radial mask's ellipse, given as a position along its own (rotated) axes in units of the photo's height. */
export function radialPoint(
  geo: MaskGeometry,
  aspect: number,
  lx: number,
  ly: number,
): Point {
  const angle = (geo.angle * Math.PI) / 180;
  const x = Math.cos(angle) * lx - Math.sin(angle) * ly;
  const y = Math.sin(angle) * lx + Math.cos(angle) * ly;
  return [geo.cx + x / aspect, geo.cy + y];
}

/** The two ends of the line across the photo where a linear gradient starts or ends. */
export function linearEdge(
  geo: MaskGeometry,
  aspect: number,
  which: "start" | "end",
  half = 0.7,
): [Point, Point] {
  const px = (which === "start" ? geo.x1 : geo.x2) * aspect;
  const py = which === "start" ? geo.y1 : geo.y2;
  const dx = (geo.x2 - geo.x1) * aspect;
  const dy = geo.y2 - geo.y1;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;
  return [
    [(px - nx * half) / aspect, py - ny * half],
    [(px + nx * half) / aspect, py + ny * half],
  ];
}

/* ---------- what the graphics card needs ---------- */

const TYPE: Record<MaskKind, number> = {
  linear: 0,
  radial: 1,
  brush: 2,
  range: 3,
};

/** Everything about the visible masks, packed into the arrays the shader reads (up to six, four numbers each). */
export function maskUniforms(masks: Mask[]) {
  const size = MAX_MASKS * 4;
  const a = new Float32Array(size);
  const g = new Float32Array(size);
  const r = new Float32Array(size);
  const c = new Float32Array(size);
  const l = new Float32Array(size);
  const adjA = new Float32Array(size);
  const adjB = new Float32Array(size);

  masks.slice(0, MAX_MASKS).forEach((mask, i) => {
    const at = i * 4;
    const { geo, range, adjust } = mask;
    a.set(
      [
        TYPE[mask.kind],
        mask.invert ? 1 : 0,
        mask.density / 100,
        clamp(mask.feather / 100, 0.02, 1),
      ],
      at,
    );
    if (mask.kind === "linear") g.set([geo.x1, geo.y1, geo.x2, geo.y2], at);
    else if (mask.kind === "radial")
      g.set([geo.cx, geo.cy, geo.rx, geo.ry], at);
    r.set(
      [
        (geo.angle * Math.PI) / 180,
        range.colorOn ? 0.02 + (range.tolerance / 100) * 0.5 : 0,
        range.smooth / 100,
        i,
      ],
      at,
    );
    c.set([range.r / 255, range.g / 255, range.b / 255, 0], at);
    l.set(
      [
        range.lumaOn ? 1 : 0,
        range.lumaLow / 100,
        range.lumaHigh / 100,
        range.lumaSmooth / 100,
      ],
      at,
    );
    adjA.set(
      [
        adjust.exposure,
        adjust.contrast / 100,
        adjust.highlights / 100,
        adjust.shadows / 100,
      ],
      at,
    );
    adjB.set(
      [
        adjust.temperature / 100,
        adjust.tint / 100,
        adjust.vibrance / 100,
        adjust.saturation / 100,
      ],
      at,
    );
  });

  return { a, g, r, c, l, adjA, adjB };
}
