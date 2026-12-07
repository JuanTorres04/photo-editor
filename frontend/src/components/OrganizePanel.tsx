import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { getErrorMessage } from "../lib/errors";
import { cleanTagName } from "../lib/organize";
import { useLibraryViewStore } from "../store/libraryViewStore";
import { useOrganizeStore } from "../store/organizeStore";
import { useToastStore } from "../store/toastStore";

interface OrganizePanelProps {
  /** The ids of the photos selected right now. */
  selectedIds: string[];
  busy: boolean;
}

export function OrganizePanel({ selectedIds, busy }: OrganizePanelProps) {
  const albums = useOrganizeStore((state) => state.albums);
  const tags = useOrganizeStore((state) => state.tags);
  const tagLinks = useOrganizeStore((state) => state.tagLinks);
  const addToAlbum = useOrganizeStore((state) => state.addToAlbum);
  const removeFromAlbum = useOrganizeStore((state) => state.removeFromAlbum);
  const addTag = useOrganizeStore((state) => state.addTag);
  const removeTag = useOrganizeStore((state) => state.removeTag);
  const albumId = useLibraryViewStore((state) => state.albumId);
  const push = useToastStore((state) => state.push);

  const [target, setTarget] = useState("");
  const [tag, setTag] = useState("");
  const [working, setWorking] = useState(false);

  const none = selectedIds.length === 0;
  const disabled = none || busy || working;
  const activeAlbum = albums.find((album) => album.id === albumId) ?? null;
  const targetAlbum = albums.find((album) => album.id === target) ?? null;

  // the tags on the selection, with how many of the selected photos have each
  const chips = useMemo(() => {
    const selected = new Set(selectedIds);
    const counts = new Map<string, number>();
    for (const link of tagLinks) {
      if (selected.has(link.photo_id))
        counts.set(link.tag_id, (counts.get(link.tag_id) ?? 0) + 1);
    }
    return tags
      .filter((item) => counts.has(item.id))
      .map((item) => ({ ...item, count: counts.get(item.id) ?? 0 }));
  }, [selectedIds, tagLinks, tags]);

  const run = async (action: () => Promise<void>, message: string) => {
    setWorking(true);
    try {
      await action();
      push(message, "success");
    } catch (err) {
      push(getErrorMessage(err));
    } finally {
      setWorking(false);
    }
  };

  const handleAdd = () => {
    if (!targetAlbum) return;
    void run(
      async () => {
        await addToAlbum(targetAlbum.id, selectedIds);
        setTarget("");
      },
      `Added ${selectedIds.length} ${selectedIds.length === 1 ? "photo" : "photos"} to "${targetAlbum.name}".`,
    );
  };

  const handleRemove = () => {
    if (!activeAlbum) return;
    void run(
      () => removeFromAlbum(activeAlbum.id, selectedIds),
      `Removed ${selectedIds.length} ${selectedIds.length === 1 ? "photo" : "photos"} from "${activeAlbum.name}".`,
    );
  };

  const handleTag = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const clean = cleanTagName(tag);
    if (clean === "") return;
    void run(
      async () => {
        await addTag(clean, selectedIds);
        setTag("");
      },
      `Tagged ${selectedIds.length} ${selectedIds.length === 1 ? "photo" : "photos"} "${clean}".`,
    );
  };

  return (
    <div
      className="lib-organize"
      role="group"
      aria-label="Albums and tags for the selected photos"
    >
      <fieldset className="sel-group" disabled={disabled}>
        <label className="visually-hidden" htmlFor="org-album">
          Add the selected photos to an album
        </label>
        <select
          id="org-album"
          value={target}
          onChange={(event) => setTarget(event.target.value)}
        >
          <option value="">Add to album...</option>
          {albums.map((album) => (
            <option key={album.id} value={album.id}>
              {album.name}
            </option>
          ))}
        </select>
        <button type="button" disabled={target === ""} onClick={handleAdd}>
          Add
        </button>
        {activeAlbum && (
          <button type="button" className="ghost" onClick={handleRemove}>
            Remove from "{activeAlbum.name}"
          </button>
        )}
      </fieldset>

      <form className="tag-form" onSubmit={handleTag}>
        <label className="visually-hidden" htmlFor="org-tag">
          Tag the selected photos
        </label>
        <input
          id="org-tag"
          type="text"
          list="org-tag-list"
          placeholder="Add a tag"
          maxLength={30}
          autoComplete="off"
          disabled={disabled}
          value={tag}
          onChange={(event) => setTag(event.target.value)}
        />
        <datalist id="org-tag-list">
          {tags.map((item) => (
            <option key={item.id} value={item.name} />
          ))}
        </datalist>
        <button type="submit" disabled={disabled || cleanTagName(tag) === ""}>
          Add tag
        </button>
      </form>

      {none ? (
        <span className="muted">
          Select photos to add them to albums or tag them.
        </span>
      ) : (
        <ul className="tag-chips" aria-label="Tags on the selected photos">
          {chips.length === 0 && <li className="muted">No tags yet.</li>}
          {chips.map((chip) => (
            <li key={chip.id} className="tag-chip">
              <span>
                {chip.name}
                {chip.count < selectedIds.length && (
                  <small>
                    {" "}
                    {chip.count}/{selectedIds.length}
                  </small>
                )}
              </span>
              <button
                type="button"
                aria-label={`Remove the tag ${chip.name} from the selected photos`}
                disabled={busy || working}
                onClick={() =>
                  void run(
                    () => removeTag(chip.id, selectedIds),
                    `Removed "${chip.name}".`,
                  )
                }
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
