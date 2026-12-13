import { describe, expect, it } from "vitest";
import { DEFAULT_CROP } from "./geometry";
import { applyLook, lookOnly } from "./looks";
import { newMask } from "./masks";
import { DEFAULT_SETTINGS } from "./settings";

const edited = {
  ...DEFAULT_SETTINGS,
  exposure: 1,
  crop: { ...DEFAULT_CROP, w: 0.5 },
  masks: [newMask("brush", [])],
};

describe("lookOnly and applyLook", () => {
  it("a copied look never carries a crop or masks", () => {
    const look = lookOnly(edited);
    expect(look.exposure).toBe(1);
    expect(look.crop).toEqual(DEFAULT_CROP);
    expect(look.masks).toEqual([]);
  });

  it("pasting a look keeps the target photo's own crop and masks", () => {
    const target = {
      ...DEFAULT_SETTINGS,
      crop: { ...DEFAULT_CROP, h: 0.25 },
      masks: [newMask("radial", [])],
    };
    const result = applyLook(lookOnly(edited), target);
    expect(result.exposure).toBe(1);
    expect(result.crop).toEqual(target.crop);
    expect(result.masks).toEqual(target.masks);
  });
});
