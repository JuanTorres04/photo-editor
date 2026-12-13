import { describe, expect, it } from "vitest";
import {
  DEFAULT_CURVES,
  buildLut,
  curvesAreIdentity,
  insertPoint,
  isLinear,
  linearPoints,
  makeCurve,
  normalizeCurves,
  sCurve,
} from "./curves";
import type { Point } from "./curves";

describe("makeCurve", () => {
  it("is the identity for a straight line", () => {
    const curve = makeCurve(linearPoints());
    for (const x of [0, 0.1, 0.5, 0.9, 1]) expect(curve(x)).toBeCloseTo(x, 6);
  });

  it("keeps both ends fixed, darkens shadows, and brightens highlights in an S-curve", () => {
    const curve = makeCurve(sCurve(0.8));
    expect(curve(0)).toBe(0);
    expect(curve(1)).toBe(1);
    expect(curve(0.25)).toBeLessThan(0.25);
    expect(curve(0.75)).toBeGreaterThan(0.75);
    expect(curve(0.5)).toBeCloseTo(0.5, 6);
  });

  it("never goes backwards, even for a strong S-curve", () => {
    const curve = makeCurve(sCurve(1.2));
    let previous = curve(0);
    for (let i = 1; i <= 400; i++) {
      const value = curve(i / 400);
      expect(value).toBeGreaterThanOrEqual(previous - 1e-9);
      previous = value;
    }
  });

  it("stays between 0 and 1 for wild points", () => {
    const curve = makeCurve([
      [0, 0],
      [0.1, 1],
      [0.2, 0],
      [1, 1],
    ]);
    for (let i = 0; i <= 100; i++) {
      expect(curve(i / 100)).toBeGreaterThanOrEqual(0);
      expect(curve(i / 100)).toBeLessThanOrEqual(1);
    }
  });
});

describe("buildLut", () => {
  it("is the identity for the default curves", () => {
    const lut = buildLut(DEFAULT_CURVES);
    expect(lut).toHaveLength(1024);
    for (const i of [0, 1, 64, 128, 200, 255]) {
      expect(lut[i * 4]).toBe(i);
      expect(lut[i * 4 + 1]).toBe(i);
      expect(lut[i * 4 + 2]).toBe(i);
      expect(lut[i * 4 + 3]).toBe(255);
    }
  });

  it("only changes the channel whose curve was edited", () => {
    const lut = buildLut({
      ...DEFAULT_CURVES,
      red: [
        [0, 0],
        [0.5, 0.7],
        [1, 1],
      ],
    });
    expect(lut[128 * 4]).toBeGreaterThan(160);
    expect(lut[128 * 4 + 1]).toBe(128);
    expect(lut[128 * 4 + 2]).toBe(128);
  });
});

describe("normalizeCurves", () => {
  it("falls back to straight lines for garbage", () => {
    expect(normalizeCurves("nonsense")).toEqual(DEFAULT_CURVES);
    expect(normalizeCurves(null)).toEqual(DEFAULT_CURVES);
    expect(normalizeCurves({ master: "x" })).toEqual(DEFAULT_CURVES);
  });

  it("clamps points into range and keeps both end points", () => {
    const result = normalizeCurves({
      master: [
        [0, -5],
        [0.5, 2],
        [1, 1],
      ],
    });
    expect(result.master).toEqual([
      [0, 0],
      [0.5, 1],
      [1, 1],
    ]);
  });

  it("drops points that sit too close together", () => {
    const result = normalizeCurves({
      master: [
        [0, 0],
        [0.5, 0.4],
        [0.505, 0.9],
        [1, 1],
      ],
    });
    expect(result.master).toHaveLength(3);
  });
});

describe("insertPoint", () => {
  it("adds a point in order and reports where it went", () => {
    const result = insertPoint(linearPoints(), [0.5, 0.6]);
    expect(result?.points).toHaveLength(3);
    expect(result?.index).toBe(1);
  });

  it("refuses points too close to an existing one or to the ends", () => {
    const three: Point[] = [
      [0, 0],
      [0.5, 0.5],
      [1, 1],
    ];
    expect(insertPoint(three, [0.51, 0.9])).toBeNull();
    expect(insertPoint(three, [0.01, 0.2])).toBeNull();
  });

  it("refuses to go past twelve points", () => {
    const full = Array.from({ length: 12 }, (_, i): Point => [i / 11, i / 11]);
    expect(insertPoint(full, [0.05, 0.05])).toBeNull();
  });
});

describe("identity checks", () => {
  it("recognises straight lines", () => {
    expect(isLinear(linearPoints())).toBe(true);
    expect(isLinear(sCurve(0.5))).toBe(false);
    expect(curvesAreIdentity(DEFAULT_CURVES)).toBe(true);
    expect(curvesAreIdentity({ ...DEFAULT_CURVES, blue: sCurve(0.5) })).toBe(
      false,
    );
  });
});
