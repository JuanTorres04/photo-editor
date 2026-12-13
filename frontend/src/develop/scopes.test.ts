import { describe, expect, it } from "vitest";
import { computeScopes } from "./scopes";

describe("computeScopes", () => {
  it("counts channels, brightness levels, and color strength", () => {
    // one pure red pixel and one black pixel
    const scope = computeScopes(
      new Uint8Array([255, 0, 0, 255, 0, 0, 0, 255]),
      2,
      1,
    );
    expect(scope.r[255]).toBe(1);
    expect(scope.r[0]).toBe(1);
    expect(scope.g[0]).toBe(2);
    expect(scope.luma[54]).toBe(1);
    expect(scope.luma[0]).toBe(1);
    expect(scope.meanSat).toBeCloseTo(0.5, 6);
    expect(scope.columns).toBe(2);
    expect(scope.waveform).toHaveLength(2 * 256);
  });
});
