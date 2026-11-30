import type { CSSProperties } from "react";

interface ValueSliderProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  decimals: number;
  /** The value that counts as "unchanged" (default 0). */
  neutral?: number;
  /** Set to false to hide the reset button. */
  resettable?: boolean;
  /** Colours painted on the track, showing which colours this slider controls. */
  gradient?: string;
  /** A small coloured dot shown next to the label. */
  swatch?: string;
  onChange: (value: number) => void;
  onReset: () => void;
}

function formatValue(value: number, decimals: number, signed: boolean): string {
  const text = value.toFixed(decimals);
  return signed && value > 0 ? `+${text}` : text;
}

export function ValueSlider({
  id,
  label,
  value,
  min,
  max,
  step,
  decimals,
  neutral = 0,
  resettable = true,
  gradient,
  swatch,
  onChange,
  onReset,
}: ValueSliderProps) {
  const changed = value !== neutral;
  const text = formatValue(value, decimals, min < 0);

  // Without a painted track, the coloured part runs from the neutral point to the handle
  const range = max - min;
  const at = ((value - min) / range) * 100;
  const zero = ((neutral - min) / range) * 100;
  const style = {
    "--s": `${Math.min(at, zero)}%`,
    "--e": `${Math.max(at, zero)}%`,
    ...(gradient ? { "--track": gradient } : {}),
  } as CSSProperties;

  return (
    <div className={changed ? "adjust changed" : "adjust"}>
      <div className="adjust-row">
        <label htmlFor={id}>
          {swatch && (
            <span
              className="swatch"
              style={{ background: swatch }}
              aria-hidden="true"
            />
          )}
          {label}
        </label>
        <span className="adjust-value">{text}</span>
        {resettable && (
          <button
            type="button"
            className="ghost adjust-reset"
            onClick={onReset}
            aria-label={`Reset ${label}`}
          >
            ↺
          </button>
        )}
      </div>
      <input
        id={id}
        className={gradient ? "adjust-range colored" : "adjust-range"}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={style}
        aria-valuetext={text}
        onChange={(event) => onChange(Number(event.target.value))}
        onDoubleClick={onReset}
      />
    </div>
  );
}
