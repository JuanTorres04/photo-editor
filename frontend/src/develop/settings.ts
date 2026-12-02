import { DEFAULT_CURVES, curvesAreIdentity, normalizeCurves } from "./curves";
import type { CurveSet } from "./curves";
import { DEFAULT_CROP, cropIsIdentity, normalizeCrop } from "./geometry";
import type { CropSettings } from "./geometry";
import {
  DEFAULT_GRADING,
  DEFAULT_MIXER,
  gradingIsIdentity,
  mixerIsIdentity,
  normalizeGrading,
  normalizeMixer,
} from "./grading";
import type { GradingSet, MixerSet } from "./grading";
import { normalizeMasks } from "./masks";
import type { Mask } from "./masks";

// A type alias (not an interface) so it can be stored in the database's JSON column.
export type EditSettings = {
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  temperature: number;
  tint: number;
  vibrance: number;
  saturation: number;
  sharpen: number;
  vignette: number;
  grain: number;
  curves: CurveSet;
  crop: CropSettings;
  grading: GradingSet;
  mixer: MixerSet;
  masks: Mask[];
};

/** The settings that are a single number, which is everything the plain sliders control. */
export type SettingKey = Exclude<
  keyof EditSettings,
  "curves" | "crop" | "grading" | "mixer" | "masks"
>;

export const DEFAULT_SETTINGS: EditSettings = {
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  temperature: 0,
  tint: 0,
  vibrance: 0,
  saturation: 0,
  sharpen: 0,
  vignette: 0,
  grain: 0,
  curves: DEFAULT_CURVES,
  crop: DEFAULT_CROP,
  grading: DEFAULT_GRADING,
  mixer: DEFAULT_MIXER,
  masks: [],
};

export interface SliderSpec {
  key: SettingKey;
  label: string;
  min: number;
  max: number;
  step: number;
  decimals: number;
  /** Colours painted on the slider's track, showing what moving it does. */
  gradient?: string;
}

export interface SliderGroup {
  id: string;
  title: string;
  sliders: SliderSpec[];
}

export const GRADIENTS = {
  exposure: "linear-gradient(90deg, #050505, #8f8f8f 50%, #ffffff)",
  temperature:
    "linear-gradient(90deg, #3d7bff, #8fb2ff 30%, #dfe1e6 50%, #ffd27a 72%, #ffa21f)",
  tint: "linear-gradient(90deg, #2fd07a, #a8e6c0 30%, #dedede 50%, #f0a7e0 72%, #e03cc2)",
  vivid:
    "linear-gradient(90deg, #7b7b7b, #ff7a5c 25%, #ffd45c 45%, #5cd68a 65%, #5cb7ff 82%, #b05cff)",
};

const percent = (
  key: SettingKey,
  label: string,
  gradient?: string,
): SliderSpec => ({
  key,
  label,
  min: -100,
  max: 100,
  step: 1,
  decimals: 0,
  gradient,
});

const amount = (key: SettingKey, label: string): SliderSpec => ({
  key,
  label,
  min: 0,
  max: 100,
  step: 1,
  decimals: 0,
});

export const SLIDER_GROUPS: SliderGroup[] = [
  {
    id: "light",
    title: "Light",
    sliders: [
      {
        key: "exposure",
        label: "Exposure",
        min: -5,
        max: 5,
        step: 0.05,
        decimals: 2,
        gradient: GRADIENTS.exposure,
      },
      percent("contrast", "Contrast"),
      percent("highlights", "Highlights"),
      percent("shadows", "Shadows"),
      percent("whites", "Whites"),
      percent("blacks", "Blacks"),
    ],
  },
  {
    id: "color",
    title: "Color",
    sliders: [
      percent("temperature", "Temperature", GRADIENTS.temperature),
      percent("tint", "Tint", GRADIENTS.tint),
      percent("vibrance", "Vibrance", GRADIENTS.vivid),
      percent("saturation", "Saturation", GRADIENTS.vivid),
    ],
  },
  {
    id: "effects",
    title: "Effects",
    sliders: [
      amount("sharpen", "Sharpening"),
      percent("vignette", "Vignette"),
      amount("grain", "Grain"),
    ],
  },
];

const ALL_SPECS = SLIDER_GROUPS.flatMap((group) => group.sliders);

export function isDefault(settings: EditSettings): boolean {
  return (
    ALL_SPECS.every(
      (spec) => settings[spec.key] === DEFAULT_SETTINGS[spec.key],
    ) &&
    curvesAreIdentity(settings.curves) &&
    cropIsIdentity(settings.crop) &&
    gradingIsIdentity(settings.grading) &&
    mixerIsIdentity(settings.mixer) &&
    settings.masks.length === 0
  );
}

/** Turns whatever came out of the database into safe settings: unknown keys dropped, numbers clamped. */
export function normalizeSettings(value: unknown): EditSettings {
  const result: EditSettings = { ...DEFAULT_SETTINGS };
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return result;

  const source = value as Record<string, unknown>;
  for (const spec of ALL_SPECS) {
    const raw = source[spec.key];
    if (typeof raw === "number" && Number.isFinite(raw)) {
      result[spec.key] = Math.min(spec.max, Math.max(spec.min, raw));
    }
  }
  result.curves = normalizeCurves(source.curves);
  result.crop = normalizeCrop(source.crop);
  result.grading = normalizeGrading(source.grading);
  result.mixer = normalizeMixer(source.mixer);
  result.masks = normalizeMasks(source.masks);
  return result;
}
