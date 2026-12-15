import type { Database } from "../types/database";
import { supabase } from "./supabase";

export type Album = Database["public"]["Tables"]["albums"]["Row"];
export type Tag = Database["public"]["Tables"]["tags"]["Row"];
export type AlbumLink = { album_id: string; photo_id: string };
export type TagLink = { photo_id: string; tag_id: string };

/** These match the limits enforced by the database. */
export const MAX_ALBUMS = 20;
export const MAX_TAGS = 50;
export const MAX_TAGS_PER_PHOTO = 15;

function stripControl(value: string): string {
  let result = "";
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    result += code < 32 || code === 127 ? " " : char;
  }
  return result;
}

/** Tidies an album name the way the database does: no control characters, single spaces, at most 60 letters. */
export function cleanAlbumName(value: string): string {
  return stripControl(value).replace(/\s+/g, " ").trim().slice(0, 60).trim();
}

/** Tidies a tag the way the database does: no leading #, single spaces, lower case, at most 30 letters. */
export function cleanTagName(value: string): string {
  return stripControl(value)
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^#+\s*/, "")
    .trim()
    .toLowerCase()
    .slice(0, 30)
    .trim();
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

export async function listOrganize() {
  const [albums, tags, albumLinks, tagLinks] = await Promise.all([
    supabase.from("albums").select("*").order("name", { ascending: true }),
    supabase.from("tags").select("*").order("name", { ascending: true }),
    supabase.from("album_photos").select("album_id, photo_id"),
    supabase.from("photo_tags").select("photo_id, tag_id"),
  ]);
  for (const result of [albums, tags, albumLinks, tagLinks]) {
    if (result.error) throw result.error;
  }
  return {
    albums: albums.data ?? [],
    tags: tags.data ?? [],
    albumLinks: albumLinks.data ?? [],
    tagLinks: tagLinks.data ?? [],
  };
}

export async function createAlbum(name: string): Promise<Album> {
  const { data, error } = await supabase
    .from("albums")
    .insert({ name })
    .select()
    .single();
  if (error)
    throw isUniqueViolation(error)
      ? new Error("You already have an album with that name.")
      : error;
  return data;
}

export async function renameAlbum(id: string, name: string): Promise<Album> {
  const { data, error } = await supabase
    .from("albums")
    .update({ name })
    .eq("id", id)
    .select()
    .single();
  if (error)
    throw isUniqueViolation(error)
      ? new Error("You already have an album with that name.")
      : error;
  return data;
}

export async function deleteAlbum(id: string): Promise<void> {
  const { error } = await supabase.from("albums").delete().eq("id", id);
  if (error) throw error;
}

export async function linkAlbum(
  albumId: string,
  photoIds: string[],
): Promise<void> {
  if (photoIds.length === 0) return;
  const rows = photoIds.map((photo_id) => ({ album_id: albumId, photo_id }));
  const { error } = await supabase
    .from("album_photos")
    .upsert(rows, { onConflict: "album_id,photo_id", ignoreDuplicates: true });
  if (error) throw error;
}

export async function unlinkAlbum(
  albumId: string,
  photoIds: string[],
): Promise<void> {
  if (photoIds.length === 0) return;
  const { error } = await supabase
    .from("album_photos")
    .delete()
    .eq("album_id", albumId)
    .in("photo_id", photoIds);
  if (error) throw error;
}

export async function createTag(name: string): Promise<Tag> {
  const { data, error } = await supabase
    .from("tags")
    .insert({ name })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteTag(id: string): Promise<void> {
  const { error } = await supabase.from("tags").delete().eq("id", id);
  if (error) throw error;
}

export async function linkTag(
  tagId: string,
  photoIds: string[],
): Promise<void> {
  if (photoIds.length === 0) return;
  const rows = photoIds.map((photo_id) => ({ photo_id, tag_id: tagId }));
  const { error } = await supabase
    .from("photo_tags")
    .upsert(rows, { onConflict: "photo_id,tag_id", ignoreDuplicates: true });
  if (error) throw error;
}

export async function unlinkTag(
  tagId: string,
  photoIds: string[],
): Promise<void> {
  if (photoIds.length === 0) return;
  const { error } = await supabase
    .from("photo_tags")
    .delete()
    .eq("tag_id", tagId)
    .in("photo_id", photoIds);
  if (error) throw error;
}
