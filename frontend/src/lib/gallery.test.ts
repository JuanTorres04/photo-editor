import { describe, expect, it } from "vitest";
import {
  buildLinkMaps,
  commonValue,
  filterAndSort,
  filtersActive,
} from "./gallery";
import type { Filters } from "./gallery";
import type { Photo } from "./photos";

function photo(id: string, extra: Record<string, unknown> = {}): Photo {
  return {
    id,
    title: id,
    rating: 0,
    flag: "none",
    color_label: "none",
    created_at: "2026-01-01T00:00:00Z",
    ...extra,
  } as unknown as Photo;
}

const none: Filters = {
  search: "",
  minRating: 0,
  flag: "all",
  labels: [],
  albumId: null,
  tagIds: [],
};
const noLinks = buildLinkMaps([], []);
const ids = (photos: Photo[]): string[] => photos.map((item) => item.id);

const library = [
  photo("sunset", {
    rating: 5,
    flag: "pick",
    color_label: "red",
    created_at: "2026-03-01T00:00:00Z",
  }),
  photo("forest", {
    rating: 3,
    color_label: "green",
    created_at: "2026-02-01T00:00:00Z",
  }),
  photo("blurry", {
    rating: 1,
    flag: "reject",
    created_at: "2026-01-01T00:00:00Z",
  }),
];

describe("filterAndSort", () => {
  it("shows everything with no filters, newest first", () => {
    expect(ids(filterAndSort(library, none, "newest", noLinks))).toEqual([
      "sunset",
      "forest",
      "blurry",
    ]);
    expect(ids(filterAndSort(library, none, "oldest", noLinks))).toEqual([
      "blurry",
      "forest",
      "sunset",
    ]);
  });

  it("filters by minimum rating, flag, and label", () => {
    expect(
      ids(filterAndSort(library, { ...none, minRating: 3 }, "newest", noLinks)),
    ).toEqual(["sunset", "forest"]);
    expect(
      ids(
        filterAndSort(library, { ...none, flag: "reject" }, "newest", noLinks),
      ),
    ).toEqual(["blurry"]);
    expect(
      ids(filterAndSort(library, { ...none, flag: "none" }, "newest", noLinks)),
    ).toEqual(["forest"]);
    expect(
      ids(
        filterAndSort(
          library,
          { ...none, labels: ["green", "red"] },
          "newest",
          noLinks,
        ),
      ),
    ).toEqual(["sunset", "forest"]);
  });

  it("searches names without caring about case", () => {
    expect(
      ids(
        filterAndSort(library, { ...none, search: "  FOR" }, "newest", noLinks),
      ),
    ).toEqual(["forest"]);
  });

  it("filters by album", () => {
    const links = buildLinkMaps([{ album_id: "a1", photo_id: "forest" }], []);
    expect(
      ids(filterAndSort(library, { ...none, albumId: "a1" }, "newest", links)),
    ).toEqual(["forest"]);
    expect(
      ids(
        filterAndSort(
          library,
          { ...none, albumId: "missing" },
          "newest",
          links,
        ),
      ),
    ).toEqual([]);
  });

  it("requires every chosen tag", () => {
    const links = buildLinkMaps(
      [],
      [
        { photo_id: "sunset", tag_id: "t1" },
        { photo_id: "sunset", tag_id: "t2" },
        { photo_id: "forest", tag_id: "t1" },
      ],
    );
    expect(
      ids(filterAndSort(library, { ...none, tagIds: ["t1"] }, "newest", links)),
    ).toEqual(["sunset", "forest"]);
    expect(
      ids(
        filterAndSort(
          library,
          { ...none, tagIds: ["t1", "t2"] },
          "newest",
          links,
        ),
      ),
    ).toEqual(["sunset"]);
  });

  it("sorts by rating (ties go to the newest) and by name with numbers in order", () => {
    expect(ids(filterAndSort(library, none, "rating", noLinks))).toEqual([
      "sunset",
      "forest",
      "blurry",
    ]);
    const names = [
      photo("IMG 10", { title: "IMG 10" }),
      photo("IMG 2", { title: "IMG 2" }),
    ];
    expect(ids(filterAndSort(names, none, "name", noLinks))).toEqual([
      "IMG 2",
      "IMG 10",
    ]);
  });

  it("does not change the list it was given", () => {
    const before = ids(library);
    filterAndSort(library, none, "oldest", noLinks);
    expect(ids(library)).toEqual(before);
  });
});

describe("filtersActive and commonValue", () => {
  it("knows when any filter is on", () => {
    expect(filtersActive(none)).toBe(false);
    expect(filtersActive({ ...none, search: " x " })).toBe(true);
    expect(filtersActive({ ...none, albumId: "a" })).toBe(true);
    expect(filtersActive({ ...none, tagIds: ["t"] })).toBe(true);
  });

  it("finds the value a whole selection shares", () => {
    expect(
      commonValue(
        [photo("a", { rating: 4 }), photo("b", { rating: 4 })],
        (p) => p.rating,
      ),
    ).toBe(4);
    expect(
      commonValue(
        [photo("a", { rating: 4 }), photo("b", { rating: 2 })],
        (p) => p.rating,
      ),
    ).toBeNull();
    expect(commonValue([], (p) => p.rating)).toBeNull();
  });
});
