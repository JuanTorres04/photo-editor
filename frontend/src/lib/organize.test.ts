import { describe, expect, it, vi } from "vitest";

// the real client needs browser settings; these tests only use the name-cleaning helpers
vi.mock("./supabase", () => ({ supabase: {} }));

import { cleanAlbumName, cleanTagName } from "./organize";

describe("cleanTagName", () => {
  it("lower-cases, drops leading #, and collapses spaces", () => {
    expect(cleanTagName("  #Sunset   Glow ")).toBe("sunset glow");
  });

  it("removes control characters and limits the length", () => {
    expect(cleanTagName("a\u0007b\u0000c")).toBe("a b c");
    expect(cleanTagName("x".repeat(100))).toHaveLength(30);
    expect(cleanTagName("  ###  ")).toBe("");
  });
});

describe("cleanAlbumName", () => {
  it("keeps the capitals but tidies the rest", () => {
    expect(cleanAlbumName("  Summer   2026  ")).toBe("Summer 2026");
    expect(cleanAlbumName("y".repeat(100))).toHaveLength(60);
  });
});
