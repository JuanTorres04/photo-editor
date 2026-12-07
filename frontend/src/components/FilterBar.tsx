import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import { LABELS, SORT_OPTIONS, filtersActive } from "../lib/gallery";
import type { FlagFilter } from "../lib/gallery";
import { useLibraryViewStore } from "../store/libraryViewStore";
import { useOrganizeStore } from "../store/organizeStore";
import { RatingControl } from "./RatingControl";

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
  const albumId = useLibraryViewStore((state) => state.albumId);
  const tagIds = useLibraryViewStore((state) => state.tagIds);
  const sort = useLibraryViewStore((state) => state.sort);
  const tileSize = useLibraryViewStore((state) => state.tileSize);
  const setSearch = useLibraryViewStore((state) => state.setSearch);
  const setMinRating = useLibraryViewStore((state) => state.setMinRating);
  const setFlag = useLibraryViewStore((state) => state.setFlag);
  const toggleLabel = useLibraryViewStore((state) => state.toggleLabel);
  const toggleTag = useLibraryViewStore((state) => state.toggleTag);
  const setSort = useLibraryViewStore((state) => state.setSort);
  const setTileSize = useLibraryViewStore((state) => state.setTileSize);
  const clearFilters = useLibraryViewStore((state) => state.clearFilters);
  const tags = useOrganizeStore((state) => state.tags);

  const menuRef = useRef<HTMLDetailsElement>(null);
  const active = filtersActive({
    search,
    minRating,
    flag,
    labels,
    albumId,
    tagIds,
  });

  // the tag menu closes when you click elsewhere or press Esc
  useEffect(() => {
    const close = (event: Event) => {
      const menu = menuRef.current;
      if (!menu || !menu.open) return;
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (
        event instanceof PointerEvent &&
        event.target instanceof Node &&
        menu.contains(event.target)
      )
        return;
      menu.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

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

      {tags.length > 0 && (
        <details className="tag-filter" ref={menuRef}>
          <summary>
            Tags{tagIds.length > 0 ? ` (${tagIds.length})` : ""}
          </summary>
          <div
            className="tag-menu"
            role="group"
            aria-label="Show photos that have all of these tags"
          >
            {tags.map((tag) => (
              <label key={tag.id} className="check">
                <input
                  type="checkbox"
                  checked={tagIds.includes(tag.id)}
                  onChange={() => toggleTag(tag.id)}
                />
                {tag.name}
              </label>
            ))}
          </div>
        </details>
      )}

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
          if (next) setSort(next.id);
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
