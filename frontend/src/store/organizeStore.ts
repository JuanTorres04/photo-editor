import { create } from "zustand";
import { getErrorMessage } from "../lib/errors";
import {
  MAX_ALBUMS,
  MAX_TAGS,
  cleanAlbumName,
  cleanTagName,
  createAlbum,
  createTag,
  deleteAlbum,
  deleteTag,
  linkAlbum,
  linkTag,
  listOrganize,
  renameAlbum,
  unlinkAlbum,
  unlinkTag,
} from "../lib/organize";
import type { Album, AlbumLink, Tag, TagLink } from "../lib/organize";

type LoadStatus = "idle" | "loading" | "ready" | "error";

const byName = <T extends { name: string }>(a: T, b: T): number =>
  a.name.localeCompare(b.name, undefined, {
    sensitivity: "base",
    numeric: true,
  });

interface OrganizeState {
  ownerId: string | null;
  albums: Album[];
  tags: Tag[];
  albumLinks: AlbumLink[];
  tagLinks: TagLink[];
  status: LoadStatus;
  error: string | null;
  load: (userId: string) => Promise<void>;
  createAlbum: (name: string) => Promise<Album>;
  renameAlbum: (id: string, name: string) => Promise<void>;
  deleteAlbum: (id: string) => Promise<void>;
  addToAlbum: (albumId: string, photoIds: string[]) => Promise<void>;
  removeFromAlbum: (albumId: string, photoIds: string[]) => Promise<void>;
  /** Adds a tag (creating it if needed) to the photos. */
  addTag: (name: string, photoIds: string[]) => Promise<void>;
  /** Takes a tag off the photos, and deletes the tag once no photo uses it. */
  removeTag: (tagId: string, photoIds: string[]) => Promise<void>;
  /** Forgets everything about photos that were deleted. */
  forgetPhotos: (photoIds: string[]) => void;
}

const EMPTY = {
  albums: [] as Album[],
  tags: [] as Tag[],
  albumLinks: [] as AlbumLink[],
  tagLinks: [] as TagLink[],
};

export const useOrganizeStore = create<OrganizeState>((set, get) => ({
  ownerId: null,
  ...EMPTY,
  status: "idle",
  error: null,

  load: async (userId) => {
    // Never show one account's albums to another account on the same browser
    if (get().ownerId !== userId) set({ ...EMPTY, ownerId: userId });
    set({ status: "loading", error: null });
    try {
      const data = await listOrganize();
      set({ ...data, status: "ready" });
    } catch (err) {
      set({ status: "error", error: getErrorMessage(err) });
    }
  },

  createAlbum: async (rawName) => {
    const name = cleanAlbumName(rawName);
    if (name === "") throw new Error("Give the album a name.");
    if (get().albums.length >= MAX_ALBUMS) {
      throw new Error(
        `You can have up to ${MAX_ALBUMS} albums. Delete one to create another.`,
      );
    }
    const album = await createAlbum(name);
    set((state) => ({ albums: [...state.albums, album].sort(byName) }));
    return album;
  },

  renameAlbum: async (id, rawName) => {
    const name = cleanAlbumName(rawName);
    if (name === "") throw new Error("Give the album a name.");
    const album = await renameAlbum(id, name);
    set((state) => ({
      albums: state.albums
        .map((item) => (item.id === id ? album : item))
        .sort(byName),
    }));
  },

  deleteAlbum: async (id) => {
    await deleteAlbum(id);
    set((state) => ({
      albums: state.albums.filter((item) => item.id !== id),
      albumLinks: state.albumLinks.filter((link) => link.album_id !== id),
    }));
  },

  addToAlbum: async (albumId, photoIds) => {
    const already = new Set(
      get()
        .albumLinks.filter((link) => link.album_id === albumId)
        .map((link) => link.photo_id),
    );
    const missing = photoIds.filter((id) => !already.has(id));
    if (missing.length === 0) return;
    await linkAlbum(albumId, missing);
    set((state) => ({
      albumLinks: [
        ...state.albumLinks,
        ...missing.map((photo_id) => ({ album_id: albumId, photo_id })),
      ],
    }));
  },

  removeFromAlbum: async (albumId, photoIds) => {
    await unlinkAlbum(albumId, photoIds);
    const removing = new Set(photoIds);
    set((state) => ({
      albumLinks: state.albumLinks.filter(
        (link) => !(link.album_id === albumId && removing.has(link.photo_id)),
      ),
    }));
  },

  addTag: async (rawName, photoIds) => {
    const name = cleanTagName(rawName);
    if (name === "") throw new Error("Type a tag first.");

    const found = get().tags.find((tag) => tag.name === name);
    let tag: Tag;
    if (found) {
      tag = found;
    } else {
      if (get().tags.length >= MAX_TAGS) {
        throw new Error(
          `You can have up to ${MAX_TAGS} tags. Remove one from all of its photos to free one up.`,
        );
      }
      tag = await createTag(name);
      const created = tag;
      set((state) => ({ tags: [...state.tags, created].sort(byName) }));
    }

    const tagId = tag.id;
    const already = new Set(
      get()
        .tagLinks.filter((link) => link.tag_id === tagId)
        .map((link) => link.photo_id),
    );
    const missing = photoIds.filter((id) => !already.has(id));
    if (missing.length === 0) return;
    await linkTag(tagId, missing);
    set((state) => ({
      tagLinks: [
        ...state.tagLinks,
        ...missing.map((photo_id) => ({ photo_id, tag_id: tagId })),
      ],
    }));
  },

  removeTag: async (tagId, photoIds) => {
    await unlinkTag(tagId, photoIds);
    const removing = new Set(photoIds);
    const remaining = get().tagLinks.filter(
      (link) => !(link.tag_id === tagId && removing.has(link.photo_id)),
    );
    set({ tagLinks: remaining });

    // a tag that no photo uses any more is tidied away
    if (!remaining.some((link) => link.tag_id === tagId)) {
      try {
        await deleteTag(tagId);
        set((state) => ({
          tags: state.tags.filter((tag) => tag.id !== tagId),
        }));
      } catch {
        // the unused tag simply stays; it is harmless
      }
    }
  },

  forgetPhotos: (photoIds) => {
    if (photoIds.length === 0) return;
    const gone = new Set(photoIds);
    set((state) => ({
      albumLinks: state.albumLinks.filter((link) => !gone.has(link.photo_id)),
      tagLinks: state.tagLinks.filter((link) => !gone.has(link.photo_id)),
    }));
  },
}));
