import { LABELS, SORT_OPTIONS, filtersActive } from "../lib/gallery";
import type { FlagFilter, SortKey } from "../lib/gallery";
import { useLibraryViewStore } from "../store/libraryViewStore";
import { RatingControl } from "./RatingControl";
import type { CSSProperties } from "react";

const FLAG_OPTIONS: Array<{ id: FlagFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "pick", label: "Picks" },
  { id: "reject", label: "Rejects" },
  { id: "none", label: "Unflagged" },
];

interface FilterBarProps {
  shown: number;
  total: number;
}

export function FilterBar({ shown, total }: FilterBarProps) {
  const search = useLibraryViewStore((state) => state.search);
  const minRating = useLibraryViewStore((state) => state.minRating);
  const flag = useLibraryViewStore((state) => state.flag);
  const labels = useLibraryViewStore((state) => state.labels);
  const sort = useLibraryViewStore((state) => state.sort);
  const tileSize = useLibraryViewStore((state) => state.tileSize);
  const setSearch = useLibraryViewStore((state) => state.setSearch);
  const setMinRating = useLibraryViewStore((state) => state.setMinRating);
  const setFlag = useLibraryViewStore((state) => state.setFlag);
  const toggleLabel = useLibraryViewStore((state) => state.toggleLabel);
  const setSort = useLibraryViewStore((state) => state.setSort);
  const setTileSize = useLibraryViewStore((state) => state.setTileSize);
  const clearFilters = useLibraryViewStore((state) => state.clearFilters);

  const active = filtersActive({ search, minRating, flag, labels });

  return (
    <div
      className="lib-filters"
      role="search"
      aria-label="Filter and sort photos"
    >
      <label className="visually-hidden" htmlFor="lib-search">
        Search photos by name
      </label>
      <input
        id="lib-search"
        type="search"
        placeholder="Search by name"
        maxLength={120}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />

      <RatingControl
        value={minRating}
        label="Show photos rated at least"
        onChange={setMinRating}
      />
      {minRating > 0 && <span className="filter-hint">and up</span>}

      <div className="seg-group" role="group" aria-label="Flag">
        {FLAG_OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            className="seg"
            aria-pressed={flag === option.id}
            onClick={() => setFlag(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="label-chips" role="group" aria-label="Color labels">
        {LABELS.map((item) => (
          <button
            key={item.id}
            type="button"
            className="label-chip"
            aria-pressed={labels.includes(item.id)}
            aria-label={`${item.name} label`}
            title={item.name}
            style={{ "--chip": item.color } as CSSProperties}
            onClick={() => toggleLabel(item.id)}
          />
        ))}
      </div>

      {active && (
        <button type="button" className="ghost" onClick={clearFilters}>
          Clear filters
        </button>
      )}

      <span className="filter-spacer" />
      <span className="filter-count" aria-live="polite">
        {active
          ? `${shown} of ${total} shown`
          : `${total} ${total === 1 ? "photo" : "photos"}`}
      </span>

      <label className="visually-hidden" htmlFor="lib-sort">
        Sort photos
      </label>
      <select
        id="lib-sort"
        value={sort}
        onChange={(event) => {
          const next = SORT_OPTIONS.find(
            (option) => option.id === event.target.value,
          );
          if (next) setSort(next.id as SortKey);
        }}
      >
        {SORT_OPTIONS.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>

      <div className="tile-size">
        <label htmlFor="tile-size">Size</label>
        <input
          id="tile-size"
          type="range"
          min={120}
          max={360}
          step={10}
          value={Math.min(360, Math.max(120, tileSize))}
          onChange={(event) => setTileSize(Number(event.target.value))}
        />
      </div>
    </div>
  );
}
