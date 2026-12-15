import { describe, expect, it } from "vitest";
import {
  DEFAULT_CROP,
  MIN_CROP,
  clampToFit,
  cropIsIdentity,
  croppedSize,
  displayToSource,
  fits,
  flipGeometry,
  normalizeCrop,
  rectOf,
  rotateGeometry,
  shrinkToFit,
  sourceToDisplay,
} from "./geometry";
import type { CropSettings } from "./geometry";

const size = { width: 4000, height: 3000 };

describe("displayToSource and sourceToDisplay", () => {
  it("map points straight through when nothing is edited", () => {
    const [x, y] = displayToSource([0.3, 0.7], DEFAULT_CROP, size);
    expect(x).toBeCloseTo(0.3, 9);
    expect(y).toBeCloseTo(0.7, 9);
  });

  it("follow a quarter turn", () => {
    const [x, y] = displayToSource(
      [0.2, 0.9],
      { ...DEFAULT_CROP, quarter: 1 },
      size,
    );
    expect(x).toBeCloseTo(0.9, 9);
    expect(y).toBeCloseTo(0.8, 9);
  });

  it("are exact inverses for every turn, flip, tilt, and crop", () => {
    const points: Array<[number, number]> = [
      [0.1, 0.1],
      [0.5, 0.5],
      [0.9, 0.3],
      [0.25, 0.8],
    ];
    for (const quarter of [0, 1, 2, 3]) {
      for (const flipH of [false, true]) {
        for (const flipV of [false, true]) {
          const crop: CropSettings = {
            x: 0.1,
            y: 0.15,
            w: 0.6,
            h: 0.5,
            angle: 12.5,
            quarter,
            flipH,
            flipV,
          };
          for (const point of points) {
            const back = sourceToDisplay(
              displayToSource(point, crop, size),
              crop,
              size,
            );
            expect(back[0]).toBeCloseTo(point[0], 6);
            expect(back[1]).toBeCloseTo(point[1], 6);
          }
        }
      }
    }
  });
});

describe("straightening", () => {
  const frame = { width: 4000, height: 3000 };
  const full = { x: 0, y: 0, w: 1, h: 1 };

  it("fits the whole photo when it is level, but not when it is tilted", () => {
    expect(fits(full, 0, frame)).toBe(true);
    expect(fits(full, 10, frame)).toBe(false);
    expect(fits({ x: 0.4, y: 0.4, w: 0.2, h: 0.2 }, 10, frame)).toBe(true);
  });

  it("shrinks a box until it fits", () => {
    const shrunk = shrinkToFit(full, 10, frame);
    expect(fits(shrunk, 10, frame)).toBe(true);
    expect(shrunk.w).toBeLessThan(1);
  });

  it("stops a box where it would leave the photo", () => {
    const small = { x: 0.4, y: 0.4, w: 0.2, h: 0.2 };
    expect(fits(clampToFit(small, full, 10, frame), 10, frame)).toBe(true);
  });
});

describe("rotate and flip", () => {
  const crop: CropSettings = {
    x: 0.1,
    y: 0.2,
    w: 0.3,
    h: 0.4,
    angle: 7,
    quarter: 0,
    flipH: true,
    flipV: false,
  };

  it("turns the box with the photo", () => {
    const turned = rotateGeometry(crop, true);
    expect(turned.quarter).toBe(1);
    const rect = rectOf(turned);
    expect(rect.x).toBeCloseTo(0.4, 9);
    expect(rect.y).toBeCloseTo(0.1, 9);
    expect(rect.w).toBeCloseTo(0.4, 9);
    expect(rect.h).toBeCloseTo(0.3, 9);
  });

  it("four quarter turns bring everything back", () => {
    let turned = crop;
    for (let i = 0; i < 4; i++) turned = rotateGeometry(turned, true);
    expect(turned.quarter).toBe(0);
    expect(turned.flipH).toBe(crop.flipH);
    expect(turned.flipV).toBe(crop.flipV);
    for (const key of ["x", "y", "w", "h", "angle"] as const)
      expect(turned[key]).toBeCloseTo(crop[key], 9);
  });

  it("flipping twice changes nothing", () => {
    for (const axis of ["h", "v"] as const) {
      const twice = flipGeometry(flipGeometry(crop, axis), axis);
      for (const key of ["x", "y", "w", "h", "angle"] as const)
        expect(twice[key]).toBeCloseTo(crop[key], 9);
      expect(twice.flipH).toBe(crop.flipH);
      expect(twice.flipV).toBe(crop.flipV);
    }
  });
});

describe("normalizeCrop and sizes", () => {
  it("falls back to no crop for garbage", () => {
    expect(normalizeCrop(null)).toEqual(DEFAULT_CROP);
    expect(normalizeCrop(5)).toEqual(DEFAULT_CROP);
    expect(cropIsIdentity(normalizeCrop([]))).toBe(true);
  });

  it("clamps wild values", () => {
    const crop = normalizeCrop({
      x: 9,
      y: -3,
      w: 5,
      h: -1,
      angle: 99,
      quarter: 7,
    });
    expect(crop.w).toBe(1);
    expect(crop.h).toBe(MIN_CROP);
    expect(crop.angle).toBe(45);
    expect(crop.x + crop.w).toBeLessThanOrEqual(1);
    expect(crop.quarter).toBeGreaterThanOrEqual(0);
    expect(crop.quarter).toBeLessThanOrEqual(3);
  });

  it("works out the finished size, counting turns", () => {
    expect(
      croppedSize(4000, 3000, { ...DEFAULT_CROP, w: 0.5, h: 0.5, quarter: 1 }),
    ).toEqual({ width: 1500, height: 2000 });
  });
});
