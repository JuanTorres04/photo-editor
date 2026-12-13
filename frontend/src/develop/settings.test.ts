import { describe, expect, it } from "vitest";
import { DEFAULT_CROP } from "./geometry";
import { DEFAULT_SETTINGS, isDefault, normalizeSettings } from "./settings";

describe("normalizeSettings", () => {
  it("gives the defaults for anything that isn't an object", () => {
    for (const bad of [null, undefined, 5, "text", [], true]) {
      expect(normalizeSettings(bad)).toEqual(DEFAULT_SETTINGS);
    }
  });

  it("keeps valid numbers and clamps the rest into each slider's range", () => {
    const result = normalizeSettings({
      exposure: 1.5,
      temperature: -20,
      contrast: -500,
      vibrance: 9999,
    });
    expect(result.exposure).toBe(1.5);
    expect(result.temperature).toBe(-20);
    expect(result.contrast).toBe(-100);
    expect(result.vibrance).toBe(100);
  });

  it("ignores unknown keys and non-numbers", () => {
    const result = normalizeSettings({
      evil: "<script>",
      exposure: "bright",
      tint: Number.NaN,
      shadows: Infinity,
    });
    expect(result).toEqual(DEFAULT_SETTINGS);
    expect("evil" in result).toBe(false);
  });

  it("survives broken nested sections", () => {
    const result = normalizeSettings({
      curves: "x",
      crop: 5,
      grading: [],
      mixer: null,
      masks: "no",
    });
    expect(result).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps a valid crop", () => {
    const result = normalizeSettings({
      crop: { ...DEFAULT_CROP, w: 0.5, angle: 3 },
    });
    expect(result.crop.w).toBe(0.5);
    expect(result.crop.angle).toBe(3);
  });
});

describe("isDefault", () => {
  it("is true only when nothing has been changed", () => {
    expect(isDefault(DEFAULT_SETTINGS)).toBe(true);
    expect(isDefault({ ...DEFAULT_SETTINGS, exposure: 0.1 })).toBe(false);
    expect(
      isDefault({
        ...DEFAULT_SETTINGS,
        crop: { ...DEFAULT_CROP, flipH: true },
      }),
    ).toBe(false);
  });
});
