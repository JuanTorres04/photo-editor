import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ActiveLabel, FlagFilter, SortKey } from "../lib/gallery";

interface ViewState {
  search: string;
  minRating: number;
  flag: FlagFilter;
  labels: ActiveLabel[];
  sort: SortKey;
  tileSize: number;
  setSearch: (value: string) => void;
  setMinRating: (value: number) => void;
  setFlag: (value: FlagFilter) => void;
  toggleLabel: (label: ActiveLabel) => void;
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
      setSort: (sort) => set({ sort }),
      setTileSize: (tileSize) => set({ tileSize }),
      clearFilters: () =>
        set({ search: "", minRating: 0, flag: "all", labels: [] }),
    }),
    {
      name: "library-view",
      // only the way you like to look at the library is remembered, not the filters
      partialize: (state) => ({ sort: state.sort, tileSize: state.tileSize }),
    },
  ),
);
