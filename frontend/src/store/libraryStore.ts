import { create } from "zustand";
import { getErrorMessage } from "../lib/errors";
import type { PhotoMeta } from "../lib/gallery";
import {
  MAX_PHOTOS,
  deletePhoto,
  importPhoto,
  listPhotos,
  signThumbs,
  updatePhotos,
} from "../lib/photos";
import type { Photo } from "../lib/photos";

export type ImportState = "queued" | "working" | "done" | "error";

export interface ImportItem {
  key: string;
  name: string;
  state: ImportState;
  message?: string;
}

type LoadStatus = "idle" | "loading" | "ready" | "error";

interface LibraryState {
  ownerId: string | null;
  photos: Photo[];
  urls: Record<string, string>;
  status: LoadStatus;
  error: string | null;
  selectedIds: string[];
  /** The photo a Shift+click range starts from. */
  anchorId: string | null;
  imports: ImportItem[];
  importing: boolean;
  load: (userId: string) => Promise<void>;
  refreshUrls: () => Promise<void>;
  selectOnly: (id: string) => void;
  toggleSelect: (id: string) => void;
  selectRange: (id: string, orderedIds: string[]) => void;
  selectMany: (ids: string[]) => void;
  /** Drops any selected photo that is no longer in the visible list. */
  keepSelected: (visibleIds: string[]) => void;
  clearSelection: () => void;
  importFiles: (files: File[], userId: string) => Promise<void>;
  /** Shows the change at once and puts it back (and throws) if saving fails. */
  updateMeta: (ids: string[], patch: Partial<PhotoMeta>) => Promise<void>;
  /** Deletes the photos one by one and returns how many could not be deleted. */
  removeMany: (photos: Photo[]) => Promise<number>;
  dismissImports: () => void;
}

const EMPTY = {
  photos: [] as Photo[],
  urls: {} as Record<string, string>,
  selectedIds: [] as string[],
  anchorId: null as string | null,
  imports: [] as ImportItem[],
  importing: false,
};

export const useLibraryStore = create<LibraryState>((set, get) => ({
  ownerId: null,
  ...EMPTY,
  status: "idle",
  error: null,

  load: async (userId) => {
    // Never show one account's photos to another account on the same browser
    if (get().ownerId !== userId) set({ ...EMPTY, ownerId: userId });
    set({ status: "loading", error: null });
    try {
      const photos = await listPhotos();
      const urls = await signThumbs(photos);
      set({ photos, urls, status: "ready" });
    } catch (err) {
      set({ status: "error", error: getErrorMessage(err) });
    }
  },

  refreshUrls: async () => {
    try {
      const urls = await signThumbs(get().photos);
      set({ urls });
    } catch {
      // The old links keep working until they expire; the next refresh will try again
    }
  },

  selectOnly: (id) => set({ selectedIds: [id], anchorId: id }),

  toggleSelect: (id) =>
    set((state) => ({
      selectedIds: state.selectedIds.includes(id)
        ? state.selectedIds.filter((item) => item !== id)
        : [...state.selectedIds, id],
      anchorId: id,
    })),

  selectRange: (id, orderedIds) =>
    set((state) => {
      const anchor =
        state.anchorId && orderedIds.includes(state.anchorId)
          ? state.anchorId
          : id;
      const a = orderedIds.indexOf(anchor);
      const b = orderedIds.indexOf(id);
      if (a < 0 || b < 0) return { selectedIds: [id], anchorId: id };
      const [from, to] = a < b ? [a, b] : [b, a];
      return { selectedIds: orderedIds.slice(from, to + 1), anchorId: anchor };
    }),

  selectMany: (ids) => set({ selectedIds: ids, anchorId: ids[0] ?? null }),

  keepSelected: (visibleIds) =>
    set((state) => {
      const visible = new Set(visibleIds);
      const kept = state.selectedIds.filter((id) => visible.has(id));
      return kept.length === state.selectedIds.length
        ? state
        : { selectedIds: kept };
    }),

  clearSelection: () => set({ selectedIds: [], anchorId: null }),

  importFiles: async (files, userId) => {
    if (get().importing || files.length === 0) return;

    const batch = Date.now();
    const items: ImportItem[] = files.map((file, index) => ({
      key: `${batch}-${index}`,
      name: file.name,
      state: "queued",
    }));
    set({ imports: items, importing: true });

    const patch = (key: string, change: Partial<ImportItem>) =>
      set((state) => ({
        imports: state.imports.map((item) =>
          item.key === key ? { ...item, ...change } : item,
        ),
      }));

    for (const [index, file] of files.entries()) {
      const key = items[index].key;
      patch(key, { state: "working" });
      try {
        if (get().photos.length >= MAX_PHOTOS) {
          throw new Error(
            `You can keep up to ${MAX_PHOTOS} photos. Delete one to import more.`,
          );
        }
        const photo = await importPhoto(file, userId);
        let urls: Record<string, string> = {};
        try {
          urls = await signThumbs([photo]);
        } catch {
          // The photo is saved; its thumbnail link will arrive on the next refresh
        }
        set((state) => ({
          photos: [photo, ...state.photos],
          urls: { ...state.urls, ...urls },
        }));
        patch(key, { state: "done" });
      } catch (err) {
        patch(key, { state: "error", message: getErrorMessage(err) });
      }
    }
    set({ importing: false });
  },

  updateMeta: async (ids, patch) => {
    const targets = new Set(ids);
    const previous = new Map(
      get()
        .photos.filter((photo) => targets.has(photo.id))
        .map((photo): [string, Photo] => [photo.id, photo]),
    );
    set((state) => ({
      photos: state.photos.map((photo) =>
        targets.has(photo.id) ? { ...photo, ...patch } : photo,
      ),
    }));
    try {
      await updatePhotos(ids, patch);
    } catch (err) {
      const keys = Object.keys(patch) as Array<keyof PhotoMeta>;
      set((state) => ({
        photos: state.photos.map((photo) => {
          const old = previous.get(photo.id);
          if (!old) return photo;
          const restored: Photo = { ...photo };
          for (const key of keys) Object.assign(restored, { [key]: old[key] });
          return restored;
        }),
      }));
      throw err;
    }
  },

  removeMany: async (photos) => {
    let failed = 0;
    for (const photo of photos) {
      try {
        await deletePhoto(photo);
        set((state) => ({
          photos: state.photos.filter((item) => item.id !== photo.id),
          selectedIds: state.selectedIds.filter((id) => id !== photo.id),
        }));
      } catch {
        failed++;
      }
    }
    return failed;
  },

  dismissImports: () => set({ imports: [] }),
}));
