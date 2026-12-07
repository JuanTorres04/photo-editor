import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ActiveLabel, FlagFilter, SortKey } from "../lib/gallery";

interface ViewState {
  search: string;
  minRating: number;
  flag: FlagFilter;
  labels: ActiveLabel[];
  albumId: string | null;
  tagIds: string[];
  sort: SortKey;
  tileSize: number;
  setSearch: (value: string) => void;
  setMinRating: (value: number) => void;
  setFlag: (value: FlagFilter) => void;
  toggleLabel: (label: ActiveLabel) => void;
  setAlbum: (id: string | null) => void;
  toggleTag: (id: string) => void;
  /** Drops an album or tags that no longer exist from the filters. */
  reconcile: (albumIds: string[], tagIds: string[]) => void;
  setSort: (value: SortKey) => void;
  setTileSize: (value: number) => void;
  clearFilters: () => void;
}

export const useLibraryViewStore = create<ViewState>()(
  persist(
    (set) => ({
      search: "",
      minRating: 0,
      flag: "all",
      labels: [],
      albumId: null,
      tagIds: [],
      sort: "newest",
      tileSize: 200,
      setSearch: (search) => set({ search }),
      setMinRating: (minRating) => set({ minRating }),
      setFlag: (flag) => set({ flag }),
      toggleLabel: (label) =>
        set((state) => ({
          labels: state.labels.includes(label)
            ? state.labels.filter((item) => item !== label)
            : [...state.labels, label],
        })),
      setAlbum: (albumId) => set({ albumId }),
      toggleTag: (id) =>
        set((state) => ({
          tagIds: state.tagIds.includes(id)
            ? state.tagIds.filter((item) => item !== id)
            : [...state.tagIds, id],
        })),
      reconcile: (albumIds, tagIds) =>
        set((state) => {
          const albumGone =
            state.albumId !== null && !albumIds.includes(state.albumId);
          const keptTags = state.tagIds.filter((id) => tagIds.includes(id));
          if (!albumGone && keptTags.length === state.tagIds.length)
            return state;
          return {
            albumId: albumGone ? null : state.albumId,
            tagIds: keptTags,
          };
        }),
      setSort: (sort) => set({ sort }),
      setTileSize: (tileSize) => set({ tileSize }),
      clearFilters: () =>
        set({
          search: "",
          minRating: 0,
          flag: "all",
          labels: [],
          albumId: null,
          tagIds: [],
        }),
    }),
    {
      name: "library-view",
      // only the way you like to look at the library is remembered, not the filters
      partialize: (state) => ({ sort: state.sort, tileSize: state.tileSize }),
    },
  ),
);
