import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import {
  displayToSource,
  orientedSize,
  sourceToDisplay,
} from "../develop/geometry";
import type { CropSettings, Size } from "../develop/geometry";
import {
  MAX_BRUSH_POINTS,
  MAX_STROKES,
  brushRadius,
  linearEdge,
  newId,
  radialPoint,
} from "../develop/masks";
import type {
  BrushOptions,
  Mask,
  MaskGeometry,
  Stroke,
} from "../develop/masks";
import { useDevelopStore } from "../store/developStore";
import { useToastStore } from "../store/toastStore";

type Point = [number, number];
type Handle = "start" | "end" | "line" | "center" | "body" | "rx" | "ry";

interface Drag {
  handle: Handle | "paint";
  /** Where the drag started, in the original photo. */
  origin: Point;
  /** The mask as it was when the drag started. */
  mask: Mask;
  strokeId: string;
  last: Point;
}

interface MaskOverlayProps {
  mask: Mask;
  crop: CropSettings;
  /** The size of the original photo, before any rotation. */
  size: Size;
  picking: boolean;
  brush: BrushOptions;
  onPick: (u: number, v: number) => void;
  onPainting: (painting: boolean) => void;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const round4 = (value: number): number => Math.round(value * 10000) / 10000;
const clampRadius = (value: number): number =>
  Math.min(3, Math.max(0.02, value));

export function MaskOverlay({
  mask,
  crop,
  size,
  picking,
  brush,
  onPick,
  onPainting,
}: MaskOverlayProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const limitWarned = useRef(false);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [cursor, setCursor] = useState<Point | null>(null);
  const setMask = useDevelopStore((state) => state.setMask);
  const endGroup = useDevelopStore((state) => state.endGroup);
  const push = useToastStore((state) => state.push);

  useEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    const measure = () =>
      setBox({ width: element.clientWidth, height: element.clientHeight });
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, []);

  const aspect = size.width / size.height;
  const long = Math.max(size.width, size.height);

  /** Where in the original photo a pointer event landed. */
  const toSource = (event: { clientX: number; clientY: number }): Point => {
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return [0.5, 0.5];
    return displayToSource(
      [
        (event.clientX - rect.left) / rect.width,
        (event.clientY - rect.top) / rect.height,
      ],
      crop,
      size,
    );
  };

  /** Where a point of the original photo is drawn, in pixels over the picture. */
  const toPx = (point: Point): Point => {
    const [u, v] = sourceToDisplay(point, crop, size);
    return [u * box.width, v * box.height];
  };

  const localPoint = (event: { clientX: number; clientY: number }): Point => {
    const rect = rootRef.current?.getBoundingClientRect();
    return rect
      ? [event.clientX - rect.left, event.clientY - rect.top]
      : [0, 0];
  };

  const clamped = (point: Point): Point => [
    clamp01(point[0]),
    clamp01(point[1]),
  ];

  const startStroke = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (mask.strokes.length >= MAX_STROKES) {
      push(
        "This brush mask has reached its stroke limit. Start a new mask to keep painting.",
      );
      return;
    }
    const point = clamped(toSource(event));
    const stroke: Stroke = {
      id: newId(),
      erase: brush.erase,
      size: brushRadius(brush.size),
      feather: brush.feather,
      flow: brush.flow,
      points: [round4(point[0]), round4(point[1])],
    };
    limitWarned.current = false;
    setMask(
      mask.id,
      (m) => ({ ...m, strokes: [...m.strokes, stroke] }),
      `stroke:${stroke.id}`,
      { sticky: true },
    );
    drag.current = {
      handle: "paint",
      origin: point,
      mask,
      strokeId: stroke.id,
      last: point,
    };
    onPainting(true);
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const extendStroke = (
    event: ReactPointerEvent<HTMLDivElement>,
    active: Drag,
  ) => {
    const point = clamped(toSource(event));
    // add points only when the brush has moved a little, so strokes stay small
    const dx = ((point[0] - active.last[0]) * size.width) / long;
    const dy = ((point[1] - active.last[1]) * size.height) / long;
    if (Math.hypot(dx, dy) < brushRadius(brush.size) * 0.12) return;

    const used = mask.strokes.reduce(
      (total, stroke) => total + stroke.points.length / 2,
      0,
    );
    if (used >= MAX_BRUSH_POINTS) {
      if (!limitWarned.current) {
        push("This brush mask is full. Start a new mask to keep painting.");
        limitWarned.current = true;
      }
      return;
    }
    active.last = point;
    const added = [round4(point[0]), round4(point[1])];
    setMask(
      mask.id,
      (m) => ({
        ...m,
        strokes: m.strokes.map((stroke) =>
          stroke.id === active.strokeId
            ? { ...stroke, points: [...stroke.points, ...added] }
            : stroke,
        ),
      }),
      `stroke:${active.strokeId}`,
      { sticky: true },
    );
  };

  const handleDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (picking) {
      const [u, v] = toSource(event);
      onPick(clamp01(u), clamp01(v));
      return;
    }
    if (mask.kind === "brush") {
      startStroke(event);
      return;
    }
    const handle = (event.target as Element).getAttribute(
      "data-handle",
    ) as Handle | null;
    if (!handle) return;
    drag.current = {
      handle,
      origin: toSource(event),
      mask,
      strokeId: "",
      last: [0, 0],
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const handleMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (picking || mask.kind === "brush") setCursor(localPoint(event));
    const active = drag.current;
    if (!active) return;
    if (active.handle === "paint") {
      extendStroke(event, active);
      return;
    }

    const point = toSource(event);
    const dx = point[0] - active.origin[0];
    const dy = point[1] - active.origin[1];
    const original = active.mask.geo;
    const apply = (geo: MaskGeometry): void =>
      setMask(mask.id, (m) => ({ ...m, geo }), `geo:${active.handle}`, {
        sticky: true,
      });

    switch (active.handle) {
      case "start":
        apply({ ...original, x1: point[0], y1: point[1] });
        break;
      case "end":
        apply({ ...original, x2: point[0], y2: point[1] });
        break;
      case "line":
        apply({
          ...original,
          x1: original.x1 + dx,
          y1: original.y1 + dy,
          x2: original.x2 + dx,
          y2: original.y2 + dy,
        });
        break;
      case "center":
        apply({ ...original, cx: point[0], cy: point[1] });
        break;
      case "body":
        apply({ ...original, cx: original.cx + dx, cy: original.cy + dy });
        break;
      case "rx":
      case "ry": {
        // measure the pointer along the ellipse's own axes
        const angle = (original.angle * Math.PI) / 180;
        const px = (point[0] - original.cx) * aspect;
        const py = point[1] - original.cy;
        const lx = Math.cos(angle) * px + Math.sin(angle) * py;
        const ly = -Math.sin(angle) * px + Math.cos(angle) * py;
        if (active.handle === "rx") {
          const rx = clampRadius(Math.abs(lx));
          apply({
            ...original,
            rx,
            ry: event.shiftKey
              ? clampRadius((original.ry * rx) / original.rx)
              : original.ry,
          });
        } else {
          const ry = clampRadius(Math.abs(ly));
          apply({
            ...original,
            ry,
            rx: event.shiftKey
              ? clampRadius((original.rx * ry) / original.ry)
              : original.rx,
          });
        }
        break;
      }
    }
  };

  const handleUp = () => {
    if (drag.current?.handle === "paint") onPainting(false);
    drag.current = null;
    endGroup();
  };

  const mode = picking ? "pick" : mask.kind === "brush" ? "paint" : "shape";

  // the brush cursor, sized to match what will be painted
  const oriented = orientedSize(size.width, size.height, crop.quarter);
  const pixelsPerUnit =
    box.width > 0 ? box.width / (crop.w * oriented.width) : 0;
  const cursorRadius = brushRadius(brush.size) * long * pixelsPerUnit;

  const { geo } = mask;
  let shapes = null;
  if (mode === "shape" && mask.kind === "linear") {
    const start = toPx([geo.x1, geo.y1]);
    const end = toPx([geo.x2, geo.y2]);
    const startEdge = linearEdge(geo, aspect, "start").map(toPx);
    const endEdge = linearEdge(geo, aspect, "end").map(toPx);
    shapes = (
      <>
        <line
          className="mask-guide"
          x1={startEdge[0][0]}
          y1={startEdge[0][1]}
          x2={startEdge[1][0]}
          y2={startEdge[1][1]}
        />
        <line
          className="mask-guide"
          x1={endEdge[0][0]}
          y1={endEdge[0][1]}
          x2={endEdge[1][0]}
          y2={endEdge[1][1]}
        />
        <line
          className="mask-line"
          x1={start[0]}
          y1={start[1]}
          x2={end[0]}
          y2={end[1]}
        />
        <line
          className="mask-hit"
          data-handle="line"
          x1={start[0]}
          y1={start[1]}
          x2={end[0]}
          y2={end[1]}
        />
        <circle
          className="mask-handle"
          data-handle="start"
          cx={start[0]}
          cy={start[1]}
          r={8}
        />
        <circle
          className="mask-handle"
          data-handle="end"
          cx={end[0]}
          cy={end[1]}
          r={8}
        />
      </>
    );
  } else if (mode === "shape" && mask.kind === "radial") {
    const ring = (scale: number): string =>
      Array.from({ length: 73 }, (_, i) => {
        const t = (i / 72) * Math.PI * 2;
        const [x, y] = toPx(
          radialPoint(
            geo,
            aspect,
            Math.cos(t) * geo.rx * scale,
            Math.sin(t) * geo.ry * scale,
          ),
        );
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
      }).join(" ") + "Z";
    const center = toPx([geo.cx, geo.cy]);
    const right = toPx(radialPoint(geo, aspect, geo.rx, 0));
    const bottom = toPx(radialPoint(geo, aspect, 0, geo.ry));
    shapes = (
      <>
        <path
          className="mask-guide"
          d={ring(Math.max(0.05, 1 - mask.feather / 100))}
        />
        <path className="mask-line" d={ring(1)} />
        <path className="mask-hit-fill" data-handle="body" d={ring(1)} />
        <circle
          className="mask-handle"
          data-handle="center"
          cx={center[0]}
          cy={center[1]}
          r={8}
        />
        <circle
          className="mask-handle"
          data-handle="rx"
          cx={right[0]}
          cy={right[1]}
          r={7}
        />
        <circle
          className="mask-handle"
          data-handle="ry"
          cx={bottom[0]}
          cy={bottom[1]}
          r={7}
        />
      </>
    );
  }

  return (
    <div
      ref={rootRef}
      className={`mask-overlay ${mode}`}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      onPointerLeave={() => setCursor(null)}
    >
      {box.width > 0 && (
        <svg
          className="mask-svg"
          width={box.width}
          height={box.height}
          aria-hidden="true"
        >
          {shapes}
          {mode === "paint" && cursor && (
            <circle
              className="mask-cursor"
              cx={cursor[0]}
              cy={cursor[1]}
              r={Math.max(2, cursorRadius)}
            />
          )}
          {mode === "pick" && cursor && (
            <circle
              className="mask-cursor"
              cx={cursor[0]}
              cy={cursor[1]}
              r={9}
            />
          )}
        </svg>
      )}
    </div>
  );
}
