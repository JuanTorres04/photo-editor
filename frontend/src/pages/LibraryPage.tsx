import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, CSSProperties, DragEvent, MouseEvent } from "react";
import { useNavigate } from "react-router-dom";
import { AlbumBar } from "../components/AlbumBar";
import { AmbientScene } from "../components/AmbientScene";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { FilterBar } from "../components/FilterBar";
import { ImportPanel } from "../components/ImportPanel";
import { OrganizePanel } from "../components/OrganizePanel";
import { PhotoTile } from "../components/PhotoTile";
import type { SelectMode } from "../components/PhotoTile";
import { SelectionBar } from "../components/SelectionBar";
import { WaterfallScene } from "../components/WaterfallScene";
import { lookOnly } from "../develop/looks";
import { pasteLook } from "../lib/batch";
import { loadEdit } from "../lib/edits";
import { getErrorMessage } from "../lib/errors";
import {
  LABELS,
  buildLinkMaps,
  commonValue,
  filterAndSort,
  flagOf,
  labelOf,
} from "../lib/gallery";
import type { ColorLabel, Flag, PhotoMeta } from "../lib/gallery";
import { MAX_PHOTOS } from "../lib/photos";
import { useAuthStore } from "../store/authStore";
import { useClipboardStore } from "../store/clipboardStore";
import { useLibraryStore } from "../store/libraryStore";
import { useLibraryViewStore } from "../store/libraryViewStore";
import { useOrganizeStore } from "../store/organizeStore";
import { useToastStore } from "../store/toastStore";
import { useTitle } from "../lib/useTitle";

const URL_REFRESH_MS = 50 * 60 * 1000;
const LABEL_KEYS: Record<string, ColorLabel> = Object.fromEntries(
  LABELS.filter((item) => item.key !== "").map((item) => [item.key, item.id]),
);

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return "Working late";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (
    target.isContentEditable ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  )
    return true;
  return (
    target instanceof HTMLInputElement &&
    target.type !== "range" &&
    target.type !== "checkbox"
  );
}

const count = (n: number): string => `${n} ${n === 1 ? "photo" : "photos"}`;

export function LibraryPage() {
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();
  const photos = useLibraryStore((state) => state.photos);
  const urls = useLibraryStore((state) => state.urls);
  const status = useLibraryStore((state) => state.status);
  const error = useLibraryStore((state) => state.error);
  const selectedIds = useLibraryStore((state) => state.selectedIds);
  const imports = useLibraryStore((state) => state.imports);
  const importing = useLibraryStore((state) => state.importing);
  const load = useLibraryStore((state) => state.load);
  const refreshUrls = useLibraryStore((state) => state.refreshUrls);
  const selectOnly = useLibraryStore((state) => state.selectOnly);
  const toggleSelect = useLibraryStore((state) => state.toggleSelect);
  const selectRange = useLibraryStore((state) => state.selectRange);
  const selectMany = useLibraryStore((state) => state.selectMany);
  const keepSelected = useLibraryStore((state) => state.keepSelected);
  const clearSelection = useLibraryStore((state) => state.clearSelection);
  const importFiles = useLibraryStore((state) => state.importFiles);
  const updateMeta = useLibraryStore((state) => state.updateMeta);
  const removeMany = useLibraryStore((state) => state.removeMany);
  const dismissImports = useLibraryStore((state) => state.dismissImports);

  const organizeStatus = useOrganizeStore((state) => state.status);
  const albums = useOrganizeStore((state) => state.albums);
  const tags = useOrganizeStore((state) => state.tags);
  const albumLinks = useOrganizeStore((state) => state.albumLinks);
  const tagLinks = useOrganizeStore((state) => state.tagLinks);
  const loadOrganize = useOrganizeStore((state) => state.load);
  const forgetPhotos = useOrganizeStore((state) => state.forgetPhotos);

  const search = useLibraryViewStore((state) => state.search);
  const minRating = useLibraryViewStore((state) => state.minRating);
  const flag = useLibraryViewStore((state) => state.flag);
  const labels = useLibraryViewStore((state) => state.labels);
  const albumId = useLibraryViewStore((state) => state.albumId);
  const tagIds = useLibraryViewStore((state) => state.tagIds);
  const sort = useLibraryViewStore((state) => state.sort);
  const tileSize = useLibraryViewStore((state) => state.tileSize);
  const clearFilters = useLibraryViewStore((state) => state.clearFilters);
  const reconcile = useLibraryViewStore((state) => state.reconcile);

  const copied = useClipboardStore((state) => state.copied);
  const copiedFrom = useClipboardStore((state) => state.from);
  const copyLook = useClipboardStore((state) => state.copy);
  const push = useToastStore((state) => state.push);

  const fileInput = useRef<HTMLInputElement>(null);
  const keyHandler = useRef<(event: KeyboardEvent) => void>(() => undefined);
  const [dragging, setDragging] = useState(false);
  const [confirmKind, setConfirmKind] = useState<"delete" | "paste" | null>(
    null,
  );
  const [working, setWorking] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const userId = user?.id;
  useTitle("Library");

  const links = useMemo(
    () => buildLinkMaps(albumLinks, tagLinks),
    [albumLinks, tagLinks],
  );
  const filters = useMemo(
    () => ({ search, minRating, flag, labels, albumId, tagIds }),
    [search, minRating, flag, labels, albumId, tagIds],
  );
  const visible = useMemo(
    () => filterAndSort(photos, filters, sort, links),
    [photos, filters, sort, links],
  );
  const visibleIds = useMemo(() => visible.map((photo) => photo.id), [visible]);
  const photoIdSet = useMemo(
    () => new Set(photos.map((photo) => photo.id)),
    [photos],
  );
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedPhotos = useMemo(
    () => visible.filter((photo) => selectedSet.has(photo.id)),
    [visible, selectedSet],
  );
  const selectedPhotoIds = useMemo(
    () => selectedPhotos.map((photo) => photo.id),
    [selectedPhotos],
  );

  useEffect(() => {
    if (!userId) return;
    void load(userId);
    void loadOrganize(userId);
  }, [userId, load, loadOrganize]);

  // Signed thumbnail links expire after an hour, so renew them quietly
  useEffect(() => {
    const timer = window.setInterval(() => void refreshUrls(), URL_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [refreshUrls]);

  // Photos hidden by a filter are never part of the selection
  useEffect(() => {
    keepSelected(visibleIds);
  }, [visibleIds, keepSelected]);

  // An album or tag that was deleted can't stay in the filters
  useEffect(() => {
    if (organizeStatus === "ready") {
      reconcile(
        albums.map((album) => album.id),
        tags.map((tag) => tag.id),
      );
    }
  }, [organizeStatus, albums, tags, reconcile]);

  const startImport = (files: File[]) => {
    if (!userId || importing || files.length === 0) return;
    void importFiles(files, userId);
  };

  const handlePick = (event: ChangeEvent<HTMLInputElement>) => {
    startImport(Array.from(event.target.files ?? []));
    event.target.value = ""; // lets the same file be picked again
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null))
      setDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    startImport(Array.from(event.dataTransfer.files));
  };

  const handleSelect = (id: string, mode: SelectMode) => {
    if (mode === "toggle") toggleSelect(id);
    else if (mode === "range") selectRange(id, visibleIds);
    else selectOnly(id);
  };

  // clicking the empty space around the photos clears the selection
  const handleWrapClick = (event: MouseEvent<HTMLDivElement>) => {
    if (!(event.target as HTMLElement).closest(".tile")) clearSelection();
  };

  const applyMeta = async (patch: Partial<PhotoMeta>, message: string) => {
    const ids = selectedPhotos.map((photo) => photo.id);
    if (ids.length === 0) return;
    try {
      await updateMeta(ids, patch);
      setAnnouncement(message);
    } catch (err) {
      push(getErrorMessage(err));
    }
  };

  const rate = (value: number) => {
    const n = selectedPhotos.length;
    void applyMeta(
      { rating: value },
      value === 0
        ? `Removed the rating from ${count(n)}.`
        : `Rated ${count(n)} ${value} ${value === 1 ? "star" : "stars"}.`,
    );
  };

  const setFlag = (target: Flag) => {
    // choosing the flag every selected photo already has takes it away
    const next =
      target !== "none" && commonValue(selectedPhotos, flagOf) === target
        ? "none"
        : target;
    const n = selectedPhotos.length;
    void applyMeta(
      { flag: next },
      next === "none"
        ? `Cleared the flag on ${count(n)}.`
        : `Marked ${count(n)} as ${next === "pick" ? "picked" : "rejected"}.`,
    );
  };

  const setLabel = (target: ColorLabel) => {
    const next =
      target !== "none" && commonValue(selectedPhotos, labelOf) === target
        ? "none"
        : target;
    const n = selectedPhotos.length;
    void applyMeta(
      { color_label: next },
      next === "none"
        ? `Removed the label from ${count(n)}.`
        : `Gave ${count(n)} the ${next} label.`,
    );
  };

  const openDevelop = () => {
    if (selectedPhotos.length === 1)
      navigate(`/develop/${selectedPhotos[0].id}`);
  };

  const copyEdit = async () => {
    const photo = selectedPhotos[0];
    if (selectedPhotos.length !== 1 || !photo) return;
    try {
      const settings = await loadEdit(photo.id);
      copyLook(lookOnly(settings), photo.title || "Untitled photo");
      push(
        "Edit copied. Select other photos and choose Paste edit.",
        "success",
      );
    } catch (err) {
      push(getErrorMessage(err));
    }
  };

  const runConfirmed = async () => {
    const kind = confirmKind;
    if (!kind || selectedPhotos.length === 0) {
      setConfirmKind(null);
      return;
    }
    setWorking(true);
    try {
      if (kind === "delete") {
        const ids = selectedPhotos.map((photo) => photo.id);
        const total = ids.length;
        const failed = await removeMany(selectedPhotos);
        // their album and tag links go with them
        const remaining = new Set(
          useLibraryStore.getState().photos.map((photo) => photo.id),
        );
        forgetPhotos(ids.filter((id) => !remaining.has(id)));
        if (failed === 0)
          push(
            total === 1 ? "Photo deleted." : `${total} photos deleted.`,
            "success",
          );
        else
          push(
            `${total - failed} deleted, but ${failed} couldn't be deleted. Try again.`,
          );
      } else if (copied) {
        const { done, failed } = await pasteLook(
          selectedPhotos.map((photo) => photo.id),
          copied,
        );
        if (failed === 0)
          push(`Pasted the edit onto ${count(done)}.`, "success");
        else
          push(`Pasted onto ${count(done)}, but ${failed} failed. Try again.`);
      }
    } finally {
      setWorking(false);
      setConfirmKind(null);
    }
  };

  // Keyboard shortcuts. The handler is kept fresh after every render, and listens on the whole window.
  useEffect(() => {
    keyHandler.current = (event: KeyboardEvent) => {
      if (confirmKind !== null || working || isTyping(event.target)) return;
      const modifier = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (modifier && key === "a") {
        event.preventDefault();
        selectMany(visibleIds);
        return;
      }
      if (modifier || event.altKey) return;
      if (event.key === "Escape") {
        clearSelection();
        return;
      }
      if (selectedPhotos.length === 0) return;

      if (event.key === "Delete") {
        setConfirmKind("delete");
      } else if (/^[0-5]$/.test(event.key)) {
        const value = Number(event.key);
        rate(
          value > 0 &&
            commonValue(selectedPhotos, (photo) => photo.rating) === value
            ? 0
            : value,
        );
      } else if (key === "p") {
        setFlag("pick");
      } else if (key === "x") {
        setFlag("reject");
      } else if (key === "u") {
        setFlag("none");
      } else if (LABEL_KEYS[event.key]) {
        setLabel(LABEL_KEYS[event.key]);
      } else if (key === "d") {
        openDevelop();
      } else {
        return;
      }
      event.preventDefault();
    };
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => keyHandler.current(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const openPicker = () => fileInput.current?.click();
  const gridStyle = {
    "--tile": `${Math.min(360, Math.max(120, tileSize))}px`,
  } as CSSProperties;
  const showSkeleton = status === "loading" && photos.length === 0;

  let subtitle = "";
  if (status === "ready") {
    subtitle =
      photos.length === 0
        ? "Import your first photo to begin."
        : `${count(photos.length)} ready to edit`;
  }

  const n = selectedPhotos.length;
  const confirmTitle =
    confirmKind === "paste"
      ? `Paste this edit onto ${count(n)}?`
      : n === 1
        ? "Delete this photo?"
        : `Delete ${n} photos?`;
  const confirmMessage =
    confirmKind === "paste"
      ? `The sliders, curves, color grading, and effects on ${n === 1 ? "this photo" : "these photos"} will be replaced with the edit copied from "${copiedFrom || "another photo"}". Crops and masks are kept. This can't be undone.`
      : n === 1
        ? `"${selectedPhotos[0]?.title || "Untitled photo"}" and all of its edits will be permanently deleted.`
        : `These ${n} photos and all of their edits will be permanently deleted.`;

  return (
    <div
      className="lib"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <AmbientScene className="ambient" />

      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        hidden
        onChange={handlePick}
      />

      <header className="lib-hero">
        <div>
          <p className="lib-greeting">{greeting()}</p>
          <h1>Library</h1>
          <p className="lib-sub">{subtitle}</p>
        </div>
        <div className="lib-hero-side">
          {status === "ready" && (
            <div className="quota">
              <span className="quota-text">
                <strong>{photos.length}</strong> of {MAX_PHOTOS} photos
              </span>
              <div
                className="quota-bar"
                role="progressbar"
                aria-label="Photos used"
                aria-valuemin={0}
                aria-valuemax={MAX_PHOTOS}
                aria-valuenow={photos.length}
              >
                <span
                  style={{ width: `${(photos.length / MAX_PHOTOS) * 100}%` }}
                />
              </div>
            </div>
          )}
          <button className="primary" disabled={importing} onClick={openPicker}>
            {importing ? "Importing..." : "Import photos"}
          </button>
        </div>
      </header>

      {photos.length > 0 && (
        <AlbumBar
          total={photos.length}
          photoIds={photoIdSet}
          selectedIds={selectedPhotoIds}
        />
      )}
      <FilterBar shown={visible.length} total={photos.length} />
      <SelectionBar
        selected={selectedPhotos}
        hasClipboard={copied !== null}
        busy={working}
        onRate={rate}
        onFlag={setFlag}
        onLabel={setLabel}
        onDevelop={openDevelop}
        onCopyEdit={() => void copyEdit()}
        onPasteEdit={() => setConfirmKind("paste")}
        onDelete={() => setConfirmKind("delete")}
        onClear={clearSelection}
      />
      <OrganizePanel selectedIds={selectedPhotoIds} busy={working} />
      <details className="lib-help">
        <summary>Keyboard shortcuts</summary>
        <p>
          Click selects, Ctrl or Cmd+click adds a photo, Shift+click selects a
          range, and Ctrl+A selects everything shown. Press 0 to 5 to rate, P to
          pick, X to reject, U to unflag, 6 to 9 for red, yellow, green, and
          blue labels, D to open the editor, Delete to remove, and Esc to clear.
          Press the same key again to undo it.
        </p>
      </details>
      <p className="visually-hidden" role="status">
        {announcement}
      </p>

      <div className="grid-wrap" onClick={handleWrapClick}>
        {showSkeleton && (
          <div
            className="grid"
            style={gridStyle}
            aria-busy="true"
            aria-label="Loading photos"
          >
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i} className="skeleton" />
            ))}
          </div>
        )}

        {status === "error" && (
          <div className="state-card" role="alert">
            <h2>Couldn't load your library</h2>
            <p>{error}</p>
            <button onClick={() => userId && void load(userId)}>
              Try again
            </button>
          </div>
        )}

        {status === "ready" && photos.length === 0 && (
          <div className="empty">
            <WaterfallScene variant="wide" className="empty-art" />
            <h2>Your library is empty</h2>
            <p>
              Drag photos here or import them. JPEG, PNG, and WebP up to 10 MB
              each. Your originals are never changed.
            </p>
            <button className="primary" onClick={openPicker}>
              Import photos
            </button>
          </div>
        )}

        {status === "ready" && photos.length > 0 && visible.length === 0 && (
          <div className="state-card">
            <h2>No photos match</h2>
            <p>Try fewer filters, or clear them to see everything.</p>
            <button onClick={clearFilters}>Clear filters</button>
          </div>
        )}

        {visible.length > 0 && (
          <div className="grid" style={gridStyle}>
            {visible.map((photo) => (
              <PhotoTile
                key={photo.id}
                photo={photo}
                url={urls[photo.id]}
                selected={selectedSet.has(photo.id)}
                onSelect={handleSelect}
                onOpen={(id) => navigate(`/develop/${id}`)}
              />
            ))}
          </div>
        )}
      </div>

      {dragging && <div className="drop-overlay">Drop photos to import</div>}

      <ImportPanel
        items={imports}
        importing={importing}
        onDismiss={dismissImports}
      />

      <ConfirmDialog
        open={confirmKind !== null}
        title={confirmTitle}
        message={confirmMessage}
        confirmLabel={confirmKind === "paste" ? "Paste edit" : "Delete"}
        busyLabel={confirmKind === "paste" ? "Pasting..." : "Deleting..."}
        danger={confirmKind !== "paste"}
        busy={working}
        onConfirm={() => void runConfirmed()}
        onCancel={() => setConfirmKind(null)}
      />
    </div>
  );
}
