import type { Database } from "../types/database";
import { supabase } from "./supabase";

export type ShareLink = Database["public"]["Tables"]["share_links"]["Row"];
export type LinkState = "active" | "expired" | "off";

export const EXPIRY_OPTIONS: Array<{
  id: string;
  label: string;
  days: number | null;
}> = [
  { id: "1", label: "1 day", days: 1 },
  { id: "7", label: "7 days", days: 7 },
  { id: "30", label: "30 days", days: 30 },
  { id: "never", label: "No expiry", days: null },
];

export function linkState(link: ShareLink, now = Date.now()): LinkState {
  if (link.revoked_at !== null) return "off";
  if (link.expires_at !== null && Date.parse(link.expires_at) <= now)
    return "expired";
  return "active";
}

export const shareUrl = (token: string): string =>
  `${window.location.origin}/s/${token}`;

export async function listShares(photoId: string): Promise<ShareLink[]> {
  const { data, error } = await supabase
    .from("share_links")
    .select("*")
    .eq("photo_id", photoId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}

export async function createShare(
  photoId: string,
  days: number | null,
  allowDownload: boolean,
): Promise<ShareLink> {
  const expires_at =
    days === null
      ? null
      : new Date(Date.now() + days * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from("share_links")
    .insert({ photo_id: photoId, expires_at, allow_download: allowDownload })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function setShareDownload(
  token: string,
  allowDownload: boolean,
): Promise<ShareLink> {
  const { data, error } = await supabase
    .from("share_links")
    .update({ allow_download: allowDownload })
    .eq("token", token)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function revokeShare(token: string): Promise<ShareLink> {
  const { data, error } = await supabase
    .from("share_links")
    .update({ revoked_at: new Date().toISOString() })
    .eq("token", token)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteShare(token: string): Promise<void> {
  const { error } = await supabase
    .from("share_links")
    .delete()
    .eq("token", token);
  if (error) throw error;
}

/* ---------- what a visitor without an account gets ---------- */

export interface SharedPhoto {
  title: string;
  settings: unknown;
  previewUrl: string;
  expiresAt: string | null;
  allowDownload: boolean;
}

export type SharedResult =
  | { status: "ok"; photo: SharedPhoto }
  | { status: "unavailable" }
  | { status: "error"; message: string };

export async function fetchShared(token: string): Promise<SharedResult> {
  const base = String(import.meta.env.VITE_SUPABASE_URL ?? "");
  const anonKey = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? "");
  try {
    const response = await fetch(`${base}/functions/v1/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: anonKey },
      body: JSON.stringify({ token }),
    });
    if (response.status === 404) return { status: "unavailable" };
    if (response.status === 429) {
      return {
        status: "error",
        message: "Too many requests. Please wait a minute and try again.",
      };
    }
    if (!response.ok)
      return {
        status: "error",
        message: "Something went wrong. Please try again.",
      };

    const data: unknown = await response.json();
    if (typeof data !== "object" || data === null)
      throw new Error("Unexpected answer");
    const record = data as Record<string, unknown>;
    const previewUrl = record.previewUrl;
    if (typeof previewUrl !== "string") throw new Error("Unexpected answer");
    // the picture must come from our own storage and nowhere else
    if (new URL(previewUrl).origin !== new URL(base).origin)
      throw new Error("Unexpected address");

    return {
      status: "ok",
      photo: {
        title:
          typeof record.title === "string" && record.title !== ""
            ? record.title.slice(0, 120)
            : "Shared photo",
        settings: record.settings,
        previewUrl,
        expiresAt:
          typeof record.expiresAt === "string" ? record.expiresAt : null,
        allowDownload: record.allowDownload === true,
      },
    };
  } catch {
    return {
      status: "error",
      message:
        "The photo couldn't be loaded. Check your connection and try again.",
    };
  }
}
