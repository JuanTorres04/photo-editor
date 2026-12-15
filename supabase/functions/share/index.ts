// Public endpoint behind share links. It is the only way a visitor without an account can reach a photo,
// and it hands out nothing but the small preview, the saved edit, and a short-lived link to the preview file.
import { createClient } from "npm:@supabase/supabase-js@2.45.0";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIGNED_URL_SECONDS = 300;
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 60;
const NOT_AVAILABLE = { error: "This link isn't available." };

const url = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!url || !serviceKey)
  throw new Error("The function is missing its Supabase settings.");

// The service key only ever exists here, on the server
const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Optional: lock browsers to your own site with `supabase secrets set ALLOWED_ORIGINS=https://your-site,http://localhost:5173`
const allowedOrigins = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  if (allowedOrigins.length === 0) headers["Access-Control-Allow-Origin"] = "*";
  else if (origin && allowedOrigins.includes(origin))
    headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

// A simple per-visitor limit. It is best-effort (each running copy of the function keeps its own count),
// but it stops casual hammering.
const hits = new Map<string, { count: number; resetAt: number }>();

function limited(request: Request): boolean {
  const who =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  if (hits.size > 2000) {
    for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
  }
  const entry = hits.get(who);
  if (!entry || entry.resetAt <= now) {
    hits.set(who, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_REQUESTS;
}

Deno.serve(async (request) => {
  const cors = corsHeaders(request.headers.get("origin"));
  const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        ...cors,
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });

  if (request.method === "OPTIONS")
    return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST")
    return reply(405, { error: "Method not allowed." });
  if (limited(request))
    return reply(429, { error: "Too many requests. Try again in a minute." });

  let token = "";
  try {
    const body = await request.json();
    token = typeof body?.token === "string" ? body.token.trim() : "";
  } catch {
    return reply(400, { error: "Bad request." });
  }
  // Anything that isn't a well-formed token gets the same answer as a missing one
  if (!UUID.test(token)) return reply(404, NOT_AVAILABLE);

  const { data: link, error: linkError } = await supabase
    .from("share_links")
    .select("photo_id, owner_id, expires_at, revoked_at, allow_download")
    .eq("token", token)
    .maybeSingle();
  if (linkError) {
    console.error("share_links lookup failed:", linkError.message);
    return reply(500, { error: "Something went wrong." });
  }
  if (!link || link.revoked_at !== null) return reply(404, NOT_AVAILABLE);
  if (link.expires_at !== null && Date.parse(link.expires_at) <= Date.now())
    return reply(404, NOT_AVAILABLE);

  const { data: photo, error: photoError } = await supabase
    .from("photos")
    .select("id, owner_id, title, width, height, preview_path")
    .eq("id", link.photo_id)
    .maybeSingle();
  if (photoError) {
    console.error("photo lookup failed:", photoError.message);
    return reply(500, { error: "Something went wrong." });
  }
  // The link's creator must own the photo it points to
  if (!photo || photo.owner_id !== link.owner_id)
    return reply(404, NOT_AVAILABLE);

  const [edit, signed] = await Promise.all([
    supabase
      .from("edits")
      .select("settings")
      .eq("photo_id", photo.id)
      .maybeSingle(),
    supabase.storage
      .from("photos")
      .createSignedUrl(photo.preview_path, SIGNED_URL_SECONDS),
  ]);
  if (edit.error || signed.error || !signed.data) {
    console.error(
      "share lookup failed:",
      edit.error?.message ?? signed.error?.message,
    );
    return reply(500, { error: "Something went wrong." });
  }

  return reply(200, {
    title: photo.title,
    width: photo.width,
    height: photo.height,
    settings: edit.data?.settings ?? {},
    previewUrl: signed.data.signedUrl,
    expiresAt: link.expires_at,
    allowDownload: link.allow_download === true,
  });
});
