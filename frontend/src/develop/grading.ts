export type GradeRange = "shadows" | "midtones" | "highlights" | "global";

// Type aliases (not interfaces) so they can be stored in the database's JSON column.
/** h: hue in degrees (0 to 360), a: amount of colour (0 to 100), l: luminance (-100 to 100). */
export type Grade = { h: number; a: number; l: number };
export type GradingSet = {
  shadows: Grade;
  midtones: Grade;
  highlights: Grade;
  global: Grade;
};

/** The order here is the order the wheels are sent to the graphics card. */
export const GRADE_RANGES: Array<{
  id: GradeRange;
  label: string;
  hint: string;
}> = [
  {
    id: "shadows",
    label: "Shadows",
    hint: "Tints the darkest parts of the photo.",
  },
  {
    id: "midtones",
    label: "Midtones",
    hint: "Tints everything in between, like skin and foliage.",
  },
  {
    id: "highlights",
    label: "Highlights",
    hint: "Tints the brightest parts of the photo.",
  },
  { id: "global", label: "Global", hint: "Tints the whole photo evenly." },
];

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

export const DEFAULT_GRADING: GradingSet = {
  shadows: { h: 0, a: 0, l: 0 },
  midtones: { h: 0, a: 0, l: 0 },
  highlights: { h: 0, a: 0, l: 0 },
  global: { h: 0, a: 0, l: 0 },
};

export const isGradeNeutral = (grade: Grade): boolean =>
  grade.a === 0 && grade.l === 0;

export const gradingIsIdentity = (grading: GradingSet): boolean =>
  GRADE_RANGES.every((range) => isGradeNeutral(grading[range.id]));

function normalizeGrade(value: unknown): Grade {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return { h: 0, a: 0, l: 0 };
  const source = value as Record<string, unknown>;
  const read = (key: string, low: number, high: number): number => {
    const raw = source[key];
    return typeof raw === "number" && Number.isFinite(raw)
      ? clamp(raw, low, high)
      : 0;
  };
  return {
    h: ((read("h", -3600, 3600) % 360) + 360) % 360,
    a: read("a", 0, 100),
    l: read("l", -100, 100),
  };
}

/** Turns whatever came out of the database into safe wheel settings. */
export function normalizeGrading(value: unknown): GradingSet {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return DEFAULT_GRADING;
  const source = value as Record<string, unknown>;
  return {
    shadows: normalizeGrade(source.shadows),
    midtones: normalizeGrade(source.midtones),
    highlights: normalizeGrade(source.highlights),
    global: normalizeGrade(source.global),
  };
}

/** A pure colour for a hue in degrees (0 red, 60 yellow, 120 green, 180 cyan, 240 blue, 300 magenta). */
export function hueToRgb(hue: number): [number, number, number] {
  const channel = (offset: number): number => {
    const k = (offset + hue / 60) % 6;
    return Math.min(1, Math.max(0, Math.abs(k - 3) - 1));
  };
  return [channel(0), channel(4), channel(2)];
}

/** What the graphics card needs for the wheels: a colour shift and a brightness shift for each of the four. */
export function wheelUniforms(grading: GradingSet): {
  colors: Float32Array;
  lums: Float32Array;
} {
  const colors = new Float32Array(12);
  const lums = new Float32Array(4);
  GRADE_RANGES.forEach((range, index) => {
    const grade = grading[range.id];
    const [r, g, b] = hueToRgb(grade.h);
    // shift the colour without changing overall brightness
    const mean = (r + g + b) / 3;
    const strength = (grade.a / 100) * 0.3;
    colors[index * 3] = (r - mean) * strength;
    colors[index * 3 + 1] = (g - mean) * strength;
    colors[index * 3 + 2] = (b - mean) * strength;
    lums[index] = (grade.l / 100) * 0.25;
  });
  return { colors, lums };
}

/* ---------- the colour mixer ---------- */

export type MixKind = "hue" | "sat" | "lum";

// Lists of eight values, one per colour range, each from -100 to 100.
export type MixerSet = { hue: number[]; sat: number[]; lum: number[] };

/** The eight colour ranges, with the hue (in degrees) each one is centred on. */
export const MIX_COLORS = [
  { id: "red", label: "Red", center: 0 },
  { id: "orange", label: "Orange", center: 30 },
  { id: "yellow", label: "Yellow", center: 60 },
  { id: "green", label: "Green", center: 120 },
  { id: "aqua", label: "Aqua", center: 180 },
  { id: "blue", label: "Blue", center: 240 },
  { id: "purple", label: "Purple", center: 280 },
  { id: "magenta", label: "Magenta", center: 330 },
] as const;

const MIX_KINDS: MixKind[] = ["hue", "sat", "lum"];
const zeros = (): number[] => MIX_COLORS.map(() => 0);

export const DEFAULT_MIXER: MixerSet = {
  hue: zeros(),
  sat: zeros(),
  lum: zeros(),
};

export const mixerIsIdentity = (mixer: MixerSet): boolean =>
  MIX_KINDS.every((kind) => mixer[kind].every((value) => value === 0));

function normalizeList(value: unknown): number[] {
  const list: unknown[] = Array.isArray(value) ? value : [];
  return MIX_COLORS.map((_, index) => {
    const raw = list[index];
    return typeof raw === "number" && Number.isFinite(raw)
      ? clamp(raw, -100, 100)
      : 0;
  });
}

/** Turns whatever came out of the database into safe mixer settings. */
export function normalizeMixer(value: unknown): MixerSet {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return DEFAULT_MIXER;
  const source = value as Record<string, unknown>;
  return {
    hue: normalizeList(source.hue),
    sat: normalizeList(source.sat),
    lum: normalizeList(source.lum),
  };
}

export const mixSwatch = (center: number): string => `hsl(${center} 90% 58%)`;

/** The colours painted on a mixer slider's track, showing exactly what moving it does to that colour range. */
export function mixGradient(kind: MixKind, center: number): string {
  if (kind === "hue") {
    return `linear-gradient(90deg, hsl(${center - 30} 90% 55%), hsl(${center} 90% 55%), hsl(${center + 30} 90% 55%))`;
  }
  if (kind === "sat") {
    return `linear-gradient(90deg, hsl(${center} 6% 52%), hsl(${center} 95% 52%))`;
  }
  return `linear-gradient(90deg, hsl(${center} 85% 16%), hsl(${center} 85% 52%), hsl(${center} 92% 84%))`;
}
