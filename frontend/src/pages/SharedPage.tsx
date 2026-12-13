import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Logo } from "../components/Logo";
import { croppedSize } from "../develop/geometry";
import { DevelopRenderer } from "../develop/renderer";
import { normalizeSettings } from "../develop/settings";
import type { EditSettings } from "../develop/settings";
import { APP_NAME } from "../lib/config";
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
      settings: EditSettings;
      bitmap: ImageBitmap;
    };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function SharedPage() {
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<ViewState>({ status: "loading" });
  const [glError, setGlError] = useState<string | null>(null);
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
        const decoded = await createImageBitmap(await response.blob());
        if (cancelled) {
          decoded.close();
          return;
        }
        setState({
          status: "ready",
          title: result.photo.title,
          expiresAt: result.photo.expiresAt,
          settings: normalizeSettings(result.photo.settings),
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

  return (
    <div className="shared">
      <header className="shared-bar">
        <Link className="brand" to="/">
          <Logo />
          {APP_NAME}
        </Link>
        {view.status === "ready" && view.expiresAt && (
          <span className="shared-note">
            This link expires{" "}
            {new Date(view.expiresAt).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
            })}
          </span>
        )}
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
        <span>Shared with {APP_NAME}, a browser photo editor.</span>
      </footer>
    </div>
  );
}
