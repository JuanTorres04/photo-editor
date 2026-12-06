import type { CSSProperties } from "react";
import { LABELS, commonValue, flagOf, labelOf } from "../lib/gallery";
import type { ColorLabel, Flag } from "../lib/gallery";
import type { Photo } from "../lib/photos";
import { RatingControl } from "./RatingControl";

interface SelectionBarProps {
  selected: Photo[];
  hasClipboard: boolean;
  busy: boolean;
  onRate: (value: number) => void;
  onFlag: (flag: Flag) => void;
  onLabel: (label: ColorLabel) => void;
  onDevelop: () => void;
  onCopyEdit: () => void;
  onPasteEdit: () => void;
  onDelete: () => void;
  onClear: () => void;
}

export function SelectionBar({
  selected,
  hasClipboard,
  busy,
  onRate,
  onFlag,
  onLabel,
  onDevelop,
  onCopyEdit,
  onPasteEdit,
  onDelete,
  onClear,
}: SelectionBarProps) {
  const none = selected.length === 0;
  const single = selected.length === 1;
  const rating = commonValue(selected, (photo) => photo.rating);
  const flag = commonValue(selected, flagOf);
  const label = commonValue(selected, labelOf);

  return (
    <div
      className="lib-selection"
      role="toolbar"
      aria-label="Actions for the selected photos"
    >
      <span className="sel-count" aria-live="polite">
        {none ? "No photos selected" : `${selected.length} selected`}
      </span>

      <fieldset className="sel-group" disabled={none || busy}>
        <RatingControl
          value={rating}
          label="Rating for the selected photos"
          onChange={onRate}
        />

        <div
          className="seg-group"
          role="group"
          aria-label="Flag for the selected photos"
        >
          <button
            type="button"
            className="seg"
            aria-pressed={flag === "pick"}
            title="Pick (P)"
            onClick={() => onFlag("pick")}
          >
            Pick
          </button>
          <button
            type="button"
            className="seg"
            aria-pressed={flag === "reject"}
            title="Reject (X)"
            onClick={() => onFlag("reject")}
          >
            Reject
          </button>
          <button
            type="button"
            className="seg"
            aria-pressed={flag === "none"}
            title="Unflag (U)"
            onClick={() => onFlag("none")}
          >
            Unflag
          </button>
        </div>

        <div
          className="label-chips"
          role="group"
          aria-label="Color label for the selected photos"
        >
          {LABELS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="label-chip"
              aria-pressed={label === item.id}
              aria-label={`${item.name} label`}
              title={item.key ? `${item.name} (${item.key})` : item.name}
              style={{ "--chip": item.color } as CSSProperties}
              onClick={() => onLabel(item.id)}
            />
          ))}
          <button
            type="button"
            className="label-chip none"
            aria-pressed={label === "none"}
            aria-label="No label"
            title="No label"
            onClick={() => onLabel("none")}
          >
            ✕
          </button>
        </div>
      </fieldset>

      <div className="sel-actions">
        <button
          type="button"
          disabled={!single || busy}
          title="Open in the editor (D)"
          onClick={onDevelop}
        >
          Develop
        </button>
        <button
          type="button"
          disabled={!single || busy}
          title="Copy this photo's edit"
          onClick={onCopyEdit}
        >
          Copy edit
        </button>
        <button
          type="button"
          disabled={none || !hasClipboard || busy}
          title={
            hasClipboard
              ? "Paste the copied edit onto the selected photos"
              : "Copy an edit from a photo first"
          }
          onClick={onPasteEdit}
        >
          Paste edit
        </button>
        <button
          type="button"
          className="danger"
          disabled={none || busy}
          title="Delete (Del)"
          onClick={onDelete}
        >
          Delete
        </button>
        <button
          type="button"
          className="ghost"
          disabled={none}
          title="Clear the selection (Esc)"
          onClick={onClear}
        >
          Select none
        </button>
      </div>
    </div>
  );
}
