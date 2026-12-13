# Spectral

A browser-based photo editor inspired by Lightroom and DaVinci Resolve. Edits are non-destructive: your original file is never changed, and every adjustment is saved as settings that can be undone, versioned, copied, shared, and re-rendered at full resolution when you export.

**Live site:** https://photo-editor-nine-pied.vercel.app

> Built solo for CSC 321 as a full-stack final project: React + TypeScript on the front end, Supabase (Postgres, Auth, Storage, Edge Functions) on the back end, deployed on Vercel.

## Features

| # | Feature | Where to find it |
|---|---------|------------------|
| 1 | Account sign-up and sign-in | Sign-in page, email and password |
| 2 | Validated photo upload | Library, drag and drop or the Import button (JPEG, PNG, WebP up to 10 MB) |
| 3 | Photo library grid | Library, justified gallery with a size slider |
| 4 | Albums and tags | Album bar and the Organize bar in the Library |
| 5 | Ratings, flags, color labels, filters, sorting | Library filter bar and selection bar, with keyboard shortcuts |
| 6 | Tone sliders | Develop: exposure, contrast, highlights, shadows, whites, blacks |
| 7 | Color sliders | Develop: temperature, tint, vibrance, saturation, with painted tracks |
| 8 | Effects | Develop: sharpening, vignette, grain |
| 9 | Crop, rotate, flip, straighten | Develop: Crop and Rotate, with a crop overlay and aspect presets |
| 10 | Undo, redo, named versions | Undo and Redo buttons (Ctrl+Z, Ctrl+Shift+Z), Versions panel |
| 11 | Presets and copy/paste edits | Presets panel, Copy edit and Paste edit (also onto many photos from the Library) |
| 12 | Histogram, waveform, before/after | Top of the Develop panel, and the Hold to Compare button (or `\`) |
| 13 | Export | Develop: Export to JPEG, PNG, or WebP at full resolution |
| 14 | Share links | Develop: Share, with expiry and revoke, opened by anyone at `/s/<token>` |
| 15 | Auto enhance | Develop: Auto |

**Beyond the brief:** tone curves with S-curve presets, color grading wheels, an 8-range color mixer, local adjustment masks (linear, radial, brush, color and brightness range), and animated scenes drawn on canvas.

## Tech stack

- **Front end:** React 19, TypeScript, Vite, Zustand, React Router
- **Editing engine:** WebGL2 and GLSL (every slider renders on the GPU in real time)
- **Back end:** Supabase: Postgres with row-level security, Auth, private Storage, and an Edge Function (Deno)
- **Hosting:** Vercel, with security headers and a content-security policy
- **Quality:** ESLint, Vitest unit tests, GitHub Actions CI

## Architecture

```mermaid
flowchart LR
  B[Browser: React app on Vercel] -->|Auth, data, storage under row-level security| S[(Supabase: Postgres, Auth, Storage)]
  B -->|share token| F[Edge Function: share]
  F -->|service role key, server only| S
```

The browser talks to Supabase directly for everything that belongs to the signed-in user, and every table is protected by row-level security. The only public door is the `share` Edge Function, which checks a link's token and returns a 2048 px preview and the saved edit, never the original file.

## Security

- **Passwords:** handled by Supabase Auth, which stores salted bcrypt hashes. The app never sees or stores a password beyond sending it over HTTPS.
- **Access control:** row-level security on every table (owner-only), a private storage bucket with per-user folders, and a route guard in the UI. Share links go through an Edge Function that checks expiry, revocation, and that the link's creator owns the photo.
- **Input validation:** uploads are checked by file signature (not file name), size, and pixel count. Names for albums and tags are tidied in the database. Everything read back from the database passes through normalizers that clamp and drop unexpected data. React escapes all rendered text, and the code never uses `innerHTML`.
- **Limits enforced by the database:** 30 photos per user, 10 MB per file, 20 saved versions per photo, 30 presets, 20 albums, 50 tags, 15 tags per photo, and 10 share links per photo.
- **Secrets:** no secret is in the repository. The browser only holds the Supabase anon key, which is public by design and safe because row-level security does the protecting. The service-role key exists only inside the Edge Function's environment.
- **Headers:** a content-security policy, HSTS, no framing, no content sniffing, and a locked-down permissions policy (see `frontend/vercel.json`).
- **Known tradeoff:** email confirmation is turned off so anyone can try the app without waiting on email, which Supabase's free email sender can't reliably send at volume.

## Run it yourself

You need Node 20 or newer and a free Supabase project.

```bash
git clone https://github.com/JuanTorres04/photo-editor.git
cd photo-editor/frontend
npm install
cp .env.example .env        # then fill in the two values from your Supabase project's API settings
```

Set up the back end from the repo root:

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase db push                                   # creates the tables, policies, and storage bucket
npx supabase functions deploy share --no-verify-jwt    # the public share endpoint
```

Then start the app:

```bash
cd frontend
npm run dev
```

## Scripts (in `frontend`)

| Command | What it does |
|---------|--------------|
| `npm run dev` | Start the development server |
| `npm run build` | Type-check and build for production |
| `npm run lint` | Run ESLint |
| `npm test` | Run the unit tests |

## Project structure

```
frontend/src
  develop/      editing engine: renderer and shader, curves, geometry, masks, grading, auto, export
  components/   interface pieces: sliders, wheels, curve editor, crop overlay, dialogs, library bars
  pages/        Library, Develop, sign-in, and the public shared-photo page
  store/        Zustand stores: auth, library, develop (with undo history), view, organize
  lib/          Supabase access, validation, gallery filtering, sharing
  scene/        the animated canvas backgrounds
supabase/
  migrations/   the schema, policies, limits, and indexes as versioned SQL
  functions/    the share Edge Function
.github/workflows/   CI and a keep-alive check
```

## Limits and notes

- WebGL 2 is required (every current desktop and mobile browser has it).
- Safari can't encode WebP, so exports fall back to PNG there.
- RAW files aren't supported yet. JPEG, PNG, and WebP only.
- On the free Supabase plan, projects pause after a week without activity. A scheduled workflow keeps this one awake.
