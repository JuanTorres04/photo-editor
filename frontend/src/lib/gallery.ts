import type { Photo } from "./photos";

export type Flag = "none" | "pick" | "reject";
export type ColorLabel =
  | "none"
  | "red"
  | "yellow"
  | "green"
  | "blue"
  | "purple";
export type ActiveLabel = Exclude<ColorLabel, "none">;

/** The three things you can mark on a photo. They are saved in the photo's own row. */
export type PhotoMeta = { rating: number; flag: Flag; color_label: ColorLabel };

export const LABELS: Array<{
  id: ActiveLabel;
  name: string;
  color: string;
  key: string;
}> = [
  { id: "red", name: "Red", color: "#ff6b6b", key: "6" },
  { id: "yellow", name: "Yellow", color: "#ffd45c", key: "7" },
  { id: "green", name: "Green", color: "#6fdc9c", key: "8" },
  { id: "blue", name: "Blue", color: "#6fb3ff", key: "9" },
  { id: "purple", name: "Purple", color: "#b08cff", key: "" },
];

export function flagOf(photo: Photo): Flag {
  return photo.flag === "pick" || photo.flag === "reject" ? photo.flag : "none";
}

export function labelOf(photo: Photo): ColorLabel {
  const found = LABELS.find((item) => item.id === photo.color_label);
  return found ? found.id : "none";
}

export function labelColor(label: ColorLabel): string | null {
  return LABELS.find((item) => item.id === label)?.color ?? null;
}

export type FlagFilter = "all" | Flag;
export type SortKey = "newest" | "oldest" | "name" | "rating";

export const SORT_OPTIONS: Array<{ id: SortKey; label: string }> = [
  { id: "newest", label: "Newest first" },
  { id: "oldest", label: "Oldest first" },
  { id: "name", label: "Name" },
  { id: "rating", label: "Highest rated" },
];

export interface Filters {
  search: string;
  minRating: number;
  flag: FlagFilter;
  labels: ActiveLabel[];
}

export function filtersActive(filters: Filters): boolean {
  return (
    filters.search.trim() !== "" ||
    filters.minRating > 0 ||
    filters.flag !== "all" ||
    filters.labels.length > 0
  );
}

const time = (photo: Photo): number => Date.parse(photo.created_at) || 0;
const title = (photo: Photo): string => photo.title || "Untitled photo";

/** The photos that match the filters, in the chosen order. */
export function filterAndSort(
  photos: Photo[],
  filters: Filters,
  sort: SortKey,
): Photo[] {
  const term = filters.search.trim().toLowerCase();
  const matching = photos.filter((photo) => {
    if (term !== "" && !title(photo).toLowerCase().includes(term)) return false;
    if (photo.rating < filters.minRating) return false;
    if (filters.flag !== "all" && flagOf(photo) !== filters.flag) return false;
    if (filters.labels.length > 0) {
      const label = labelOf(photo);
      if (label === "none" || !filters.labels.includes(label)) return false;
    }
    return true;
  });

  switch (sort) {
    case "oldest":
      return matching.sort((a, b) => time(a) - time(b));
    case "name":
      return matching.sort(
        (a, b) =>
          title(a).localeCompare(title(b), undefined, {
            numeric: true,
            sensitivity: "base",
          }) || time(b) - time(a),
      );
    case "rating":
      return matching.sort((a, b) => b.rating - a.rating || time(b) - time(a));
    default:
      return matching.sort((a, b) => time(b) - time(a));
  }
}

/** The value every photo in the list shares, or null if they differ (or the list is empty). */
export function commonValue<T>(
  photos: Photo[],
  read: (photo: Photo) => T,
): T | null {
  if (photos.length === 0) return null;
  const first = read(photos[0]);
  return photos.every((photo) => read(photo) === first) ? first : null;
}
