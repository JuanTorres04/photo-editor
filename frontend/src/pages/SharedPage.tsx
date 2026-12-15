import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Logo } from "../components/Logo";
import { renderExport } from "../develop/export";
import { croppedSize } from "../develop/geometry";
import { DevelopRenderer } from "../develop/renderer";
import { normalizeSettings } from "../develop/settings";
import type { EditSettings } from "../develop/settings";
import { APP_NAME } from "../lib/config";
import { downloadBlob, exportFileName } from "../lib/download";
import { getErrorMessage } from "../lib/errors";
import { fetchShared } from "../lib/share";
import { useFit } from "../lib/useFit";

type ViewState =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      title: string;
      expiresAt: string | null;
      allowDownload: boolean;
      settings: EditSettings;
      blob: Blob;
      bitmap: ImageBitmap;
    };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function SharedPage() {
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<ViewState>({ status: "loading" });
  const [glError, setGlError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const invalid = !token || !UUID.test(token);
  const view: ViewState = invalid ? { status: "unavailable" } : state;
  const bitmap = view.status === "ready" ? view.bitmap : null;
  const settings = view.status === "ready" ? view.settings : null;

  const size =
    bitmap && settings
      ? croppedSize(bitmap.width, bitmap.height, settings.crop)
      : { width: 3, height: 2 };
  const fit = useFit(size.width / size.height);

  // Shared pages stay out of search results and don't tell other sites where the visitor came from
  useEffect(() => {
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, nofollow";
    const referrer = document.createElement("meta");
    referrer.name = "referrer";
    referrer.content = "no-referrer";
    document.head.append(robots, referrer);
    return () => {
      robots.remove();
      referrer.remove();
    };
  }, []);

  // 1. Ask the server for the photo, then download the preview it points to
  useEffect(() => {
    if (!token || !UUID.test(token)) return;
    let cancelled = false;

    const run = async () => {
      const result = await fetchShared(token);
      if (cancelled) return;
      if (result.status !== "ok") {
        setState(result);
        return;
      }
      try {
        const response = await fetch(result.photo.previewUrl);
        if (!response.ok) throw new Error("The photo couldn't be loaded.");
        const blob = await response.blob();
        const decoded = await createImageBitmap(blob);
        if (cancelled) {
          decoded.close();
          return;
        }
        setState({
          status: "ready",
          title: result.photo.title,
          expiresAt: result.photo.expiresAt,
          allowDownload: result.photo.allowDownload,
          settings: normalizeSettings(result.photo.settings),
          blob,
          bitmap: decoded,
        });
      } catch (err) {
        if (!cancelled)
          setState({ status: "error", message: getErrorMessage(err) });
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [token]);

  // 2. Free the decoded image when it is no longer needed
  useEffect(() => {
    return () => {
      if (state.status === "ready") state.bitmap.close();
    };
  }, [state]);

  // 3. Draw it with the editor's own graphics code, so every edit looks exactly as the owner made it
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !bitmap || !settings) return;
    let renderer: DevelopRenderer | null = null;
    try {
      renderer = new DevelopRenderer(canvas, bitmap);
      renderer.render(settings);
    } catch (err) {
      setGlError(getErrorMessage(err));
    }
    return () => renderer?.dispose();
  }, [bitmap, settings]);

  // 4. The tab title
  useEffect(() => {
    if (state.status !== "ready") return;
    const previous = document.title;
    document.title = `${state.title} · ${APP_NAME}`;
    return () => {
      document.title = previous;
    };
  }, [state]);

  // Makes a JPEG of the edited photo, the same way the editor exports one, and saves it
  const handleDownload = async () => {
    if (view.status !== "ready") return;
    setDownloading(true);
    setDownloadError(null);
    try {
      const out = croppedSize(
        view.bitmap.width,
        view.bitmap.height,
        view.settings.crop,
      );
      const file = await renderExport(
        view.blob,
        view.settings,
        {
          id: "shared",
          label: "Shared photo",
          width: out.width,
          height: out.height,
          scale: 1,
        },
        "jpeg",
        0.92,
        () => undefined,
      );
      downloadBlob(file, exportFileName(view.title, file.type || "image/jpeg"));
    } catch (err) {
      setDownloadError(getErrorMessage(err));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="shared">
      <header className="shared-bar">
        <Link className="brand" to="/">
          <Logo />
          {APP_NAME}
        </Link>
        <div className="shared-actions">
          {view.status === "ready" && view.expiresAt && (
            <span className="shared-note">
              This link expires{" "}
              {new Date(view.expiresAt).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
              })}
            </span>
          )}
          {view.status === "ready" && view.allowDownload && !glError && (
            <button
              className="primary"
              disabled={downloading}
              aria-busy={downloading}
              onClick={() => void handleDownload()}
            >
              {downloading ? "Preparing..." : "Download"}
            </button>
          )}
        </div>
      </header>

      <main className="shared-stage" ref={fit.ref}>
        {view.status === "loading" && (
          <div className="stage-status" role="status">
            <span className="spinner" aria-hidden="true" />
            <span className="visually-hidden">Loading photo</span>
          </div>
        )}
        {view.status === "unavailable" && (
          <div className="state-card">
            <h1>This link isn't available</h1>
            <p>It may have expired, or its owner turned it off.</p>
            <Link className="button-link" to="/">
              Go to {APP_NAME}
            </Link>
          </div>
        )}
        {view.status === "error" && (
          <div className="state-card" role="alert">
            <h1>Couldn't open this photo</h1>
            <p>{view.message}</p>
            <button onClick={() => window.location.reload()}>Try again</button>
          </div>
        )}
        {view.status === "ready" && glError && (
          <div className="state-card" role="alert">
            <h1>Your browser can't show this photo</h1>
            <p>{glError}</p>
          </div>
        )}
        {view.status === "ready" && !glError && (
          <div
            className="canvas-wrap"
            style={{ width: fit.width, height: fit.height }}
          >
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={`Photo: ${view.title}`}
            />
          </div>
        )}
      </main>

      <footer className="shared-foot">
        {view.status === "ready" && (
          <h1 className="shared-title">{view.title}</h1>
        )}
        {downloadError && (
          <span className="form-error" role="alert">
            {downloadError}
          </span>
        )}
        <span>Shared with {APP_NAME}, a browser photo editor.</span>
      </footer>
    </div>
  );
}
