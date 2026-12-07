import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { getErrorMessage } from "../lib/errors";
import { MAX_ALBUMS, cleanAlbumName } from "../lib/organize";
import { useLibraryViewStore } from "../store/libraryViewStore";
import { useOrganizeStore } from "../store/organizeStore";
import { useToastStore } from "../store/toastStore";
import { ConfirmDialog } from "./ConfirmDialog";

interface AlbumBarProps {
  total: number;
  /** The photos that exist, so counts ignore photos that were deleted. */
  photoIds: Set<string>;
  /** The photos selected right now, which a new album can start with. */
  selectedIds: string[];
}

export function AlbumBar({ total, photoIds, selectedIds }: AlbumBarProps) {
  const albums = useOrganizeStore((state) => state.albums);
  const albumLinks = useOrganizeStore((state) => state.albumLinks);
  const createAlbum = useOrganizeStore((state) => state.createAlbum);
  const renameAlbum = useOrganizeStore((state) => state.renameAlbum);
  const deleteAlbum = useOrganizeStore((state) => state.deleteAlbum);
  const addToAlbum = useOrganizeStore((state) => state.addToAlbum);
  const albumId = useLibraryViewStore((state) => state.albumId);
  const setAlbum = useLibraryViewStore((state) => state.setAlbum);
  const push = useToastStore((state) => state.push);

  const inputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"idle" | "create" | "rename">("idle");
  const [name, setName] = useState("");
  const [addSelected, setAddSelected] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const active = albums.find((album) => album.id === albumId) ?? null;

  const counts = useMemo(() => {
    const result: Record<string, number> = {};
    for (const link of albumLinks) {
      if (photoIds.has(link.photo_id))
        result[link.album_id] = (result[link.album_id] ?? 0) + 1;
    }
    return result;
  }, [albumLinks, photoIds]);

  useEffect(() => {
    if (mode !== "idle") inputRef.current?.focus();
  }, [mode]);

  const startCreate = () => {
    setName("");
    setAddSelected(true);
    setMode("create");
  };

  const startRename = () => {
    setName(active?.name ?? "");
    setMode("rename");
  };

  const cancel = () => {
    setMode("idle");
    setName("");
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const clean = cleanAlbumName(name);
    if (clean === "") return;
    setBusy(true);
    try {
      if (mode === "create") {
        const album = await createAlbum(clean);
        if (addSelected && selectedIds.length > 0)
          await addToAlbum(album.id, selectedIds);
        setAlbum(album.id);
        push(`Created "${album.name}".`, "success");
      } else if (active) {
        await renameAlbum(active.id, clean);
      }
      cancel();
    } catch (err) {
      push(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!active) return;
    setBusy(true);
    try {
      await deleteAlbum(active.id);
      setAlbum(null);
      push("Album deleted. Your photos are untouched.", "success");
      setConfirmDelete(false);
    } catch (err) {
      push(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <nav className="albums" aria-label="Albums">
      <div className="album-chips">
        <button
          type="button"
          className="album-chip"
          aria-pressed={albumId === null}
          onClick={() => setAlbum(null)}
        >
          All photos <span className="album-count">{total}</span>
        </button>
        {albums.map((album) => (
          <button
            key={album.id}
            type="button"
            className="album-chip"
            aria-pressed={albumId === album.id}
            onClick={() => setAlbum(albumId === album.id ? null : album.id)}
          >
            {album.name}{" "}
            <span className="album-count">{counts[album.id] ?? 0}</span>
          </button>
        ))}
      </div>

      <div className="album-actions">
        {mode === "idle" ? (
          <>
            <button
              type="button"
              className="ghost"
              disabled={albums.length >= MAX_ALBUMS}
              onClick={startCreate}
            >
              + New album
            </button>
            {active && (
              <>
                <button type="button" className="ghost" onClick={startRename}>
                  Rename
                </button>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete album
                </button>
              </>
            )}
          </>
        ) : (
          <form className="album-form" onSubmit={(event) => void submit(event)}>
            <label className="visually-hidden" htmlFor="album-name">
              Album name
            </label>
            <input
              id="album-name"
              ref={inputRef}
              type="text"
              maxLength={60}
              placeholder="Album name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            {mode === "create" && selectedIds.length > 0 && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={addSelected}
                  onChange={(event) => setAddSelected(event.target.checked)}
                />
                Add the {selectedIds.length} selected
              </label>
            )}
            <button
              type="submit"
              className="primary"
              disabled={busy || cleanAlbumName(name) === ""}
            >
              {mode === "create" ? "Create" : "Save"}
            </button>
            <button type="button" className="ghost" onClick={cancel}>
              Cancel
            </button>
          </form>
        )}
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this album?"
        message={`The album "${active?.name ?? ""}" will be deleted. The photos in it stay in your library.`}
        confirmLabel="Delete album"
        busyLabel="Deleting..."
        busy={busy}
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmDelete(false)}
      />
    </nav>
  );
}
