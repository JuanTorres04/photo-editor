import { MAX_MASKS, newMask } from "../develop/masks";
import type {
  BrushOptions,
  Mask,
  MaskAdjust,
  MaskKind,
} from "../develop/masks";
import { GRADIENTS } from "../develop/settings";
import { useDevelopStore } from "../store/developStore";
import { ValueSlider } from "./ValueSlider";

const KINDS: Array<{ kind: MaskKind; label: string }> = [
  { kind: "linear", label: "Linear gradient" },
  { kind: "radial", label: "Radial gradient" },
  { kind: "brush", label: "Brush" },
  { kind: "range", label: "Color range" },
];

const HINTS: Record<MaskKind, string> = {
  linear:
    "Drag the two dots on the photo. The effect is full at the first dot and fades out at the second.",
  radial:
    "Drag the center dot to move it and the side dots to resize it. Hold Shift to keep its shape.",
  brush:
    "Paint on the photo to choose where the edits apply. Use Erase to take parts away.",
  range:
    "Click the photo to pick a color. Everything with a similar color is selected.",
};

const ADJUSTMENTS: Array<{
  key: keyof MaskAdjust;
  label: string;
  min: number;
  max: number;
  step: number;
  decimals: number;
  gradient?: string;
}> = [
  {
    key: "exposure",
    label: "Exposure",
    min: -5,
    max: 5,
    step: 0.05,
    decimals: 2,
    gradient: GRADIENTS.exposure,
  },
  {
    key: "contrast",
    label: "Contrast",
    min: -100,
    max: 100,
    step: 1,
    decimals: 0,
  },
  {
    key: "highlights",
    label: "Highlights",
    min: -100,
    max: 100,
    step: 1,
    decimals: 0,
  },
  {
    key: "shadows",
    label: "Shadows",
    min: -100,
    max: 100,
    step: 1,
    decimals: 0,
  },
  {
    key: "temperature",
    label: "Temperature",
    min: -100,
    max: 100,
    step: 1,
    decimals: 0,
    gradient: GRADIENTS.temperature,
  },
  {
    key: "tint",
    label: "Tint",
    min: -100,
    max: 100,
    step: 1,
    decimals: 0,
    gradient: GRADIENTS.tint,
  },
  {
    key: "vibrance",
    label: "Vibrance",
    min: -100,
    max: 100,
    step: 1,
    decimals: 0,
    gradient: GRADIENTS.vivid,
  },
  {
    key: "saturation",
    label: "Saturation",
    min: -100,
    max: 100,
    step: 1,
    decimals: 0,
    gradient: GRADIENTS.vivid,
  },
];

interface MasksPanelProps {
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  picking: boolean;
  onPicking: (on: boolean) => void;
  brush: BrushOptions;
  onBrush: (brush: BrushOptions) => void;
  showOverlay: boolean;
  onShowOverlay: (on: boolean) => void;
}

interface EditorProps {
  mask: Mask;
  picking: boolean;
  onPicking: (on: boolean) => void;
  brush: BrushOptions;
  onBrush: (brush: BrushOptions) => void;
  showOverlay: boolean;
  onShowOverlay: (on: boolean) => void;
}

function MaskEditor({
  mask,
  picking,
  onPicking,
  brush,
  onBrush,
  showOverlay,
  onShowOverlay,
}: EditorProps) {
  const setMask = useDevelopStore((state) => state.setMask);
  const edit = (update: (m: Mask) => Mask, key: string) =>
    setMask(mask.id, update, key);

  const slider = (
    id: string,
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    apply: (m: Mask, v: number) => Mask,
    options: { neutral?: number; gradient?: string; decimals?: number } = {},
  ) => (
    <ValueSlider
      key={id}
      id={`mask-${mask.id}-${id}`}
      label={label}
      value={value}
      min={min}
      max={max}
      step={step}
      decimals={options.decimals ?? 0}
      neutral={options.neutral ?? 0}
      gradient={options.gradient}
      onChange={(v) => edit((m) => apply(m, v), id)}
      onReset={() => edit((m) => apply(m, options.neutral ?? 0), `${id}-reset`)}
    />
  );

  const check = (
    label: string,
    checked: boolean,
    onChange: (on: boolean) => void,
  ) => (
    <label className="check">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );

  const { geo, range } = mask;

  return (
    <div className="mask-editor">
      <input
        type="text"
        aria-label="Mask name"
        maxLength={40}
        value={mask.name}
        onChange={(event) =>
          edit((m) => ({ ...m, name: event.target.value }), "name")
        }
      />
      <p className="range-hint">{HINTS[mask.kind]}</p>

      {mask.kind === "brush" && (
        <div className="mask-section">
          <div className="crop-actions" role="group" aria-label="Brush mode">
            <button
              type="button"
              className="seg"
              aria-pressed={!brush.erase}
              onClick={() => onBrush({ ...brush, erase: false })}
            >
              Paint
            </button>
            <button
              type="button"
              className="seg"
              aria-pressed={brush.erase}
              onClick={() => onBrush({ ...brush, erase: true })}
            >
              Erase
            </button>
            <button
              type="button"
              className="ghost"
              disabled={mask.strokes.length === 0}
              onClick={() => edit((m) => ({ ...m, strokes: [] }), "clear")}
            >
              Clear all
            </button>
          </div>
          <ValueSlider
            id="brush-size"
            label="Brush size"
            value={brush.size}
            min={1}
            max={100}
            step={1}
            decimals={0}
            neutral={brush.size}
            resettable={false}
            onChange={(v) => onBrush({ ...brush, size: v })}
            onReset={() => undefined}
          />
          <ValueSlider
            id="brush-feather"
            label="Brush softness"
            value={brush.feather}
            min={0}
            max={100}
            step={1}
            decimals={0}
            neutral={brush.feather}
            resettable={false}
            onChange={(v) => onBrush({ ...brush, feather: v })}
            onReset={() => undefined}
          />
          <ValueSlider
            id="brush-flow"
            label="Brush flow"
            value={brush.flow}
            min={5}
            max={100}
            step={1}
            decimals={0}
            neutral={brush.flow}
            resettable={false}
            onChange={(v) => onBrush({ ...brush, flow: v })}
            onReset={() => undefined}
          />
        </div>
      )}

      <div className="mask-section">
        {check("Invert the mask", mask.invert, (on) =>
          edit((m) => ({ ...m, invert: on }), "invert"),
        )}
        {check("Show the mask in red (O)", showOverlay, onShowOverlay)}
        {slider(
          "density",
          "Strength of the mask",
          mask.density,
          0,
          100,
          1,
          (m, v) => ({ ...m, density: v }),
          { neutral: 100 },
        )}
        {mask.kind === "radial" &&
          slider(
            "feather",
            "Edge softness",
            mask.feather,
            0,
            100,
            1,
            (m, v) => ({ ...m, feather: v }),
            { neutral: 50 },
          )}
      </div>

      <div className="mask-section">
        <p className="preset-heading">Narrow it down by color or brightness</p>
        {check("Limit to a color range", range.colorOn, (on) =>
          edit(
            (m) => ({ ...m, range: { ...m.range, colorOn: on } }),
            "color-on",
          ),
        )}
        <div className="crop-actions">
          <button
            type="button"
            className={picking ? "primary" : undefined}
            aria-pressed={picking}
            onClick={() => onPicking(!picking)}
          >
            {picking ? "Click the photo..." : "Pick a color from the photo"}
          </button>
          <span
            className="swatch big"
            style={{ background: `rgb(${range.r}, ${range.g}, ${range.b})` }}
            role="img"
            aria-label="The picked color"
          />
        </div>
        {slider(
          "tolerance",
          "Color range",
          range.tolerance,
          0,
          100,
          1,
          (m, v) => ({ ...m, range: { ...m.range, tolerance: v } }),
          {
            neutral: 30,
          },
        )}
        {slider(
          "smooth",
          "Color softness",
          range.smooth,
          0,
          100,
          1,
          (m, v) => ({ ...m, range: { ...m.range, smooth: v } }),
          {
            neutral: 50,
          },
        )}
        {check("Limit to a brightness range", range.lumaOn, (on) =>
          edit((m) => ({ ...m, range: { ...m.range, lumaOn: on } }), "luma-on"),
        )}
        {slider(
          "luma-low",
          "Darkest included",
          range.lumaLow,
          0,
          100,
          1,
          (m, v) => ({
            ...m,
            range: { ...m.range, lumaLow: Math.min(v, m.range.lumaHigh - 1) },
          }),
          { neutral: 0 },
        )}
        {slider(
          "luma-high",
          "Brightest included",
          range.lumaHigh,
          0,
          100,
          1,
          (m, v) => ({
            ...m,
            range: { ...m.range, lumaHigh: Math.max(v, m.range.lumaLow + 1) },
          }),
          { neutral: 100 },
        )}
        {slider(
          "luma-smooth",
          "Brightness softness",
          range.lumaSmooth,
          0,
          100,
          1,
          (m, v) => ({ ...m, range: { ...m.range, lumaSmooth: v } }),
          {
            neutral: 30,
          },
        )}
      </div>

      <div className="mask-section">
        <p className="preset-heading">Edits inside the mask</p>
        {ADJUSTMENTS.map((item) =>
          slider(
            `adj-${item.key}`,
            item.label,
            mask.adjust[item.key],
            item.min,
            item.max,
            item.step,
            (m, v) => ({ ...m, adjust: { ...m.adjust, [item.key]: v } }),
            { decimals: item.decimals, gradient: item.gradient },
          ),
        )}
      </div>

      {(mask.kind === "linear" || mask.kind === "radial") && (
        <details className="mask-section">
          <summary>Exact Position</summary>
          <div className="mask-section">
            {mask.kind === "linear" && (
              <>
                {slider(
                  "x1",
                  "Start, across",
                  geo.x1 * 100,
                  0,
                  100,
                  1,
                  (m, v) => ({ ...m, geo: { ...m.geo, x1: v / 100 } }),
                  { neutral: 50 },
                )}
                {slider(
                  "y1",
                  "Start, down",
                  geo.y1 * 100,
                  0,
                  100,
                  1,
                  (m, v) => ({ ...m, geo: { ...m.geo, y1: v / 100 } }),
                  { neutral: 20 },
                )}
                {slider(
                  "x2",
                  "End, across",
                  geo.x2 * 100,
                  0,
                  100,
                  1,
                  (m, v) => ({ ...m, geo: { ...m.geo, x2: v / 100 } }),
                  { neutral: 50 },
                )}
                {slider(
                  "y2",
                  "End, down",
                  geo.y2 * 100,
                  0,
                  100,
                  1,
                  (m, v) => ({ ...m, geo: { ...m.geo, y2: v / 100 } }),
                  { neutral: 55 },
                )}
              </>
            )}
            {mask.kind === "radial" && (
              <>
                {slider(
                  "cx",
                  "Center, across",
                  geo.cx * 100,
                  0,
                  100,
                  1,
                  (m, v) => ({ ...m, geo: { ...m.geo, cx: v / 100 } }),
                  { neutral: 50 },
                )}
                {slider(
                  "cy",
                  "Center, down",
                  geo.cy * 100,
                  0,
                  100,
                  1,
                  (m, v) => ({ ...m, geo: { ...m.geo, cy: v / 100 } }),
                  { neutral: 50 },
                )}
                {slider(
                  "rx",
                  "Width",
                  geo.rx * 100,
                  2,
                  150,
                  1,
                  (m, v) => ({ ...m, geo: { ...m.geo, rx: v / 100 } }),
                  { neutral: 40 },
                )}
                {slider(
                  "ry",
                  "Height",
                  geo.ry * 100,
                  2,
                  150,
                  1,
                  (m, v) => ({ ...m, geo: { ...m.geo, ry: v / 100 } }),
                  { neutral: 28 },
                )}
                {slider("angle", "Angle", geo.angle, -90, 90, 1, (m, v) => ({
                  ...m,
                  geo: { ...m.geo, angle: v },
                }))}
              </>
            )}
          </div>
        </details>
      )}
    </div>
  );
}

export function MasksPanel({
  selectedId,
  onSelect,
  picking,
  onPicking,
  brush,
  onBrush,
  showOverlay,
  onShowOverlay,
}: MasksPanelProps) {
  const masks = useDevelopStore((state) => state.settings.masks);
  const addMask = useDevelopStore((state) => state.addMask);
  const removeMask = useDevelopStore((state) => state.removeMask);
  const setMask = useDevelopStore((state) => state.setMask);

  const selected = masks.find((mask) => mask.id === selectedId) ?? null;
  const full = masks.length >= MAX_MASKS;

  const add = (kind: MaskKind) => {
    const mask = newMask(kind, masks);
    addMask(mask);
    onSelect(mask.id);
    onPicking(kind === "range");
  };

  const remove = (id: string) => {
    removeMask(id);
    if (selectedId === id) {
      onSelect(null);
      onPicking(false);
    }
  };

  return (
    <div className="masks">
      <p className="range-hint">
        Edit just one part of a photo, like the mountains behind someone. Add a
        mask, then use the edits inside it.
      </p>

      <div className="mask-add">
        {KINDS.map((item) => (
          <button
            key={item.kind}
            type="button"
            disabled={full}
            onClick={() => add(item.kind)}
          >
            + {item.label}
          </button>
        ))}
      </div>
      {full && (
        <p className="muted">
          You can have up to {MAX_MASKS} masks on a photo.
        </p>
      )}

      {masks.length > 0 && (
        <ul className="mask-list">
          {masks.map((mask) => (
            <li
              key={mask.id}
              className={
                mask.id === selectedId ? "mask-row selected" : "mask-row"
              }
            >
              <button
                type="button"
                className="mask-pick"
                aria-pressed={mask.id === selectedId}
                onClick={() => {
                  onSelect(mask.id === selectedId ? null : mask.id);
                  onPicking(false);
                }}
              >
                {mask.name}
              </button>
              <button
                type="button"
                className="ghost small"
                aria-pressed={mask.visible}
                aria-label={`${mask.visible ? "Turn off" : "Turn on"} ${mask.name}`}
                onClick={() =>
                  setMask(
                    mask.id,
                    (m) => ({ ...m, visible: !m.visible }),
                    "visible",
                    { discrete: true },
                  )
                }
              >
                {mask.visible ? "On" : "Off"}
              </button>
              <button
                type="button"
                className="ghost small"
                aria-label={`Delete ${mask.name}`}
                onClick={() => remove(mask.id)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && (
        <MaskEditor
          key={selected.id}
          mask={selected}
          picking={picking}
          onPicking={onPicking}
          brush={brush}
          onBrush={onBrush}
          showOverlay={showOverlay}
          onShowOverlay={onShowOverlay}
        />
      )}
    </div>
  );
}
