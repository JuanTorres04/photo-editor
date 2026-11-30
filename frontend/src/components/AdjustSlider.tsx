import type { SettingKey, SliderSpec } from "../develop/settings";
import { ValueSlider } from "./ValueSlider";

interface AdjustSliderProps {
  spec: SliderSpec;
  value: number;
  onChange: (key: SettingKey, value: number) => void;
  onReset: (key: SettingKey) => void;
}

export function AdjustSlider({
  spec,
  value,
  onChange,
  onReset,
}: AdjustSliderProps) {
  return (
    <ValueSlider
      id={`adjust-${spec.key}`}
      label={spec.label}
      value={value}
      min={spec.min}
      max={spec.max}
      step={spec.step}
      decimals={spec.decimals}
      gradient={spec.gradient}
      onChange={(next) => onChange(spec.key, next)}
      onReset={() => onReset(spec.key)}
    />
  );
}
