import { useState } from "react";
import type { CSSProperties } from "react";
import { flagOf, labelColor, labelOf } from "../lib/gallery";
import type { Photo } from "../lib/photos";

export type SelectMode = "replace" | "toggle" | "range";

interface PhotoTileProps {
  photo: Photo;
  url: string | undefined;
  selected: boolean;
  onSelect: (id: string, mode: SelectMode) => void;
  onOpen: (id: string) => void;
}

function FlagIcon() {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
      <path
        d="M3.5 2v12"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        fill="none"
      />
      <path d="M3.5 2.8h8.5l-2.4 3 2.4 3H3.5Z" fill="currentColor" />
    </svg>
  );
}

function RejectIcon() {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
      <path
        d="M4.5 4.5l7 7M11.5 4.5l-7 7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

export function PhotoTile({
  photo,
  url,
  selected,
  onSelect,
  onOpen,
}: PhotoTileProps) {
  const [loaded, setLoaded] = useState(false);
  const label = photo.title || "Untitled photo";
  const ratio = photo.width / photo.height;
  const flag = flagOf(photo);
  const color = labelOf(photo);
  const chip = labelColor(color);

  // Rows fill the full width: each tile grows in proportion to its aspect ratio
  const style = {
    flex: `${Math.round(ratio * 100)} 1 calc(var(--tile, 200px) * ${ratio.toFixed(4)})`,
  } as CSSProperties;

  const description = [
    label,
    photo.rating > 0
      ? `${photo.rating} ${photo.rating === 1 ? "star" : "stars"}`
      : "",
    flag === "pick" ? "picked" : flag === "reject" ? "rejected" : "",
    color !== "none" ? `${color} label` : "",
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <button
      type="button"
      className={flag === "reject" ? "tile rejected" : "tile"}
      style={style}
      aria-pressed={selected}
      aria-label={description}
      onClick={(event) =>
        onSelect(
          photo.id,
          event.shiftKey
            ? "range"
            : event.ctrlKey || event.metaKey
              ? "toggle"
              : "replace",
        )
      }
      onDoubleClick={() => onOpen(photo.id)}
    >
      {url ? (
        <img
          src={url}
          alt=""
          className={loaded ? "loaded" : undefined}
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
        />
      ) : (
        <span className="tile-fallback" />
      )}

      <span className="tile-badges" aria-hidden="true">
        {flag === "pick" && (
          <span className="tile-flag pick">
            <FlagIcon />
          </span>
        )}
        {flag === "reject" && (
          <span className="tile-flag reject">
            <RejectIcon />
          </span>
        )}
        {photo.rating > 0 && (
          <span className="tile-stars">{"★".repeat(photo.rating)}</span>
        )}
      </span>

      {selected && (
        <span className="tile-check" aria-hidden="true">
          ✓
        </span>
      )}
      {chip && (
        <span
          className="tile-label"
          style={{ "--chip": chip } as CSSProperties}
          aria-hidden="true"
        />
      )}
      <span className="tile-meta" aria-hidden="true">
        {label}
      </span>
    </button>
  );
}
