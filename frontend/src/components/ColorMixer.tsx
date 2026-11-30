import { useState } from "react";
import {
  MIX_COLORS,
  mixGradient,
  mixSwatch,
  mixerIsIdentity,
} from "../develop/grading";
import type { MixKind, MixerSet } from "../develop/grading";
import { ValueSlider } from "./ValueSlider";

const TABS: Array<{ id: MixKind; label: string; hint: string }> = [
  {
    id: "hue",
    label: "Hue",
    hint: "Shifts each color towards its neighbours, like turning greens more yellow or more blue.",
  },
  {
    id: "sat",
    label: "Saturation",
    hint: "Makes each color richer or more muted.",
  },
  {
    id: "lum",
    label: "Luminance",
    hint: "Makes each color lighter or darker, like deepening a blue sky.",
  },
];

interface ColorMixerProps {
  mixer: MixerSet;
  onMix: (kind: MixKind, index: number, value: number) => void;
  onReset: () => void;
}

export function ColorMixer({ mixer, onMix, onReset }: ColorMixerProps) {
  const [kind, setKind] = useState<MixKind>("hue");
  const tab = TABS.find((item) => item.id === kind) ?? TABS[0];

  return (
    <div className="mixer">
      <div className="curve-tabs" role="group" aria-label="Mixer type">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className="seg"
            aria-pressed={kind === item.id}
            onClick={() => setKind(item.id)}
          >
            {item.label}
            {mixer[item.id].some((value) => value !== 0) && (
              <span
                className="curve-dot"
                style={{ background: "var(--accent)" }}
                aria-label=" (edited)"
              />
            )}
          </button>
        ))}
      </div>
      <p className="range-hint">{tab.hint}</p>

      {MIX_COLORS.map((color, index) => (
        <ValueSlider
          key={color.id}
          id={`mix-${kind}-${color.id}`}
          label={color.label}
          swatch={mixSwatch(color.center)}
          value={mixer[kind][index]}
          min={-100}
          max={100}
          step={1}
          decimals={0}
          gradient={mixGradient(kind, color.center)}
          onChange={(value) => onMix(kind, index, value)}
          onReset={() => onMix(kind, index, 0)}
        />
      ))}

      <div className="crop-actions">
        <button
          type="button"
          className="ghost"
          disabled={mixerIsIdentity(mixer)}
          onClick={onReset}
        >
          Reset color mixer
        </button>
      </div>
      <p className="muted">
        Each slider only changes the pixels of its own color. The bar shows what
        the slider does.
      </p>
    </div>
  );
}
