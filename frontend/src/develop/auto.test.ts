import { describe, expect, it } from "vitest";
import { autoSettings } from "./auto";
import type { ScopeData } from "./scopes";

function scopeAt(level: number): ScopeData {
  const luma = new Uint32Array(256);
  luma[level] = 1000;
  const channel = new Uint32Array(256);
  channel[level] = 1000;
  return {
    r: channel,
    g: channel,
    b: channel,
    luma,
    meanSat: 0.3,
    histMax: 1000,
    columns: 1,
    waveform: new Uint16Array(256),
    waveMax: 1,
  };
}

describe("autoSettings", () => {
  it("does nothing for an empty histogram", () => {
    const result = autoSettings({
      ...scopeAt(100),
      luma: new Uint32Array(256),
    });
    expect(Object.values(result).every((value) => value === 0)).toBe(true);
  });

  it("brightens a dark photo and darkens a bright one", () => {
    expect(autoSettings(scopeAt(40)).exposure).toBeGreaterThan(0.3);
    expect(autoSettings(scopeAt(230)).exposure).toBeLessThan(0);
  });

  it("leaves a well-exposed photo nearly alone", () => {
    expect(Math.abs(autoSettings(scopeAt(118)).exposure)).toBeLessThan(0.5);
  });

  it("stays inside what the sliders allow", () => {
    for (const level of [0, 10, 60, 128, 200, 255]) {
      const result = autoSettings(scopeAt(level));
      expect(Math.abs(result.exposure)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(result.temperature)).toBeLessThanOrEqual(12);
      expect(Math.abs(result.highlights)).toBeLessThanOrEqual(75);
      expect(result.vibrance).toBeGreaterThanOrEqual(0);
      expect(result.vibrance).toBeLessThanOrEqual(36);
    }
  });
});
