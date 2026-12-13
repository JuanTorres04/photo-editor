import { describe, expect, it } from "vitest";
import {
  MAX_BRUSH_POINTS,
  MAX_MASKS,
  MAX_STROKES,
  maskUniforms,
  newMask,
  normalizeMasks,
} from "./masks";

describe("normalizeMasks", () => {
  it("gives an empty list for anything that isn't a list", () => {
    expect(normalizeMasks("no")).toEqual([]);
    expect(normalizeMasks(null)).toEqual([]);
    expect(normalizeMasks({})).toEqual([]);
  });

  it("drops entries of an unknown kind", () => {
    expect(normalizeMasks([{ kind: "banana" }, 5, null])).toEqual([]);
  });

  it("round-trips a mask through JSON unchanged", () => {
    for (const kind of ["linear", "radial", "brush", "range"] as const) {
      const mask = newMask(kind, []);
      expect(normalizeMasks(JSON.parse(JSON.stringify([mask])))).toEqual([
        mask,
      ]);
    }
  });

  it("keeps at most six masks", () => {
    const many = Array.from({ length: 10 }, () => newMask("linear", []));
    expect(normalizeMasks(many)).toHaveLength(MAX_MASKS);
  });

  it("clamps brush points into the photo", () => {
    const mask = {
      ...newMask("brush", []),
      strokes: [
        {
          id: "a",
          erase: false,
          size: 0.03,
          feather: 60,
          flow: 80,
          points: [-1, 2, 0.5, 0.5],
        },
      ],
    };
    expect(normalizeMasks([mask])[0].strokes[0].points).toEqual([
      0, 1, 0.5, 0.5,
    ]);
  });

  it("caps the number of strokes and brush points", () => {
    const stroke = (i: number) => ({
      id: `s${i}`,
      erase: false,
      size: 0.03,
      feather: 60,
      flow: 80,
      points: [0.1, 0.1],
    });
    const manyStrokes = {
      ...newMask("brush", []),
      strokes: Array.from({ length: 120 }, (_, i) => stroke(i)),
    };
    expect(normalizeMasks([manyStrokes])[0].strokes).toHaveLength(MAX_STROKES);

    const points = Array.from({ length: 8000 }, (_, i) => (i % 100) / 100);
    const manyPoints = {
      ...newMask("brush", []),
      strokes: [
        { id: "big", erase: false, size: 0.03, feather: 60, flow: 80, points },
      ],
    };
    expect(normalizeMasks([manyPoints])[0].strokes[0].points).toHaveLength(
      MAX_BRUSH_POINTS * 2,
    );
  });
});

describe("newMask", () => {
  it("numbers masks of the same kind", () => {
    const first = newMask("brush", []);
    expect(first.name).toBe("Brush 1");
    expect(newMask("brush", [first]).name).toBe("Brush 2");
    expect(newMask("radial", [first]).name).toBe("Radial gradient 1");
  });

  it("starts a color range mask with the color limit switched on", () => {
    expect(newMask("range", []).range.colorOn).toBe(true);
    expect(newMask("linear", []).range.colorOn).toBe(false);
  });
});

describe("maskUniforms", () => {
  it("packs six masks of four numbers each", () => {
    const data = maskUniforms([newMask("linear", [])]);
    expect(data.a).toHaveLength(24);
    expect(data.a[0]).toBe(0); // linear
    expect(data.a[2]).toBe(1); // full density
  });
});
