import { describe, expect, it } from "vitest";
import {
  DEFAULT_GRADING,
  DEFAULT_MIXER,
  MIX_COLORS,
  gradingIsIdentity,
  hueToRgb,
  mixGradient,
  mixerIsIdentity,
  normalizeGrading,
  normalizeMixer,
  wheelUniforms,
} from "./grading";

describe("hueToRgb", () => {
  it("gives the pure colors", () => {
    const cases: Array<[number, number[]]> = [
      [0, [1, 0, 0]],
      [60, [1, 1, 0]],
      [120, [0, 1, 0]],
      [180, [0, 1, 1]],
      [240, [0, 0, 1]],
    ];
    for (const [hue, expected] of cases) {
      hueToRgb(hue).forEach((value, i) =>
        expect(value).toBeCloseTo(expected[i], 9),
      );
    }
  });
});

describe("wheelUniforms", () => {
  it("does nothing for neutral wheels", () => {
    const { colors, lums } = wheelUniforms(DEFAULT_GRADING);
    expect(Array.from(colors).every((value) => value === 0)).toBe(true);
    expect(Array.from(lums).every((value) => value === 0)).toBe(true);
  });

  it("tints without changing overall brightness", () => {
    const { colors } = wheelUniforms({
      ...DEFAULT_GRADING,
      shadows: { h: 0, a: 100, l: 0 },
    });
    expect(colors[0]).toBeGreaterThan(0);
    expect(colors[1]).toBeLessThan(0);
    expect(colors[2]).toBeLessThan(0);
    expect(colors[0] + colors[1] + colors[2]).toBeCloseTo(0, 6);
  });
});

describe("normalizeGrading and normalizeMixer", () => {
  it("clamps wheel values and wraps the hue", () => {
    const result = normalizeGrading({ shadows: { h: 400, a: 150, l: -300 } });
    expect(result.shadows).toEqual({ h: 40, a: 100, l: -100 });
    expect(gradingIsIdentity(normalizeGrading("x"))).toBe(true);
  });

  it("always gives eight values per mixer list, clamped", () => {
    const result = normalizeMixer({ hue: [500, -500, "x"] });
    expect(result.hue).toHaveLength(MIX_COLORS.length);
    expect(result.hue.slice(0, 3)).toEqual([100, -100, 0]);
    expect(result.sat).toHaveLength(8);
    expect(mixerIsIdentity(DEFAULT_MIXER)).toBe(true);
    expect(mixerIsIdentity(result)).toBe(false);
  });

  it("paints a slider track with colors", () => {
    for (const kind of ["hue", "sat", "lum"] as const)
      expect(mixGradient(kind, 120)).toContain("hsl(");
  });
});
