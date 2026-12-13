import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AdjustSlider } from "../components/AdjustSlider";
import { CropOverlay } from "../components/CropOverlay";
import { CropPanel } from "../components/CropPanel";
import { CurveEditor } from "../components/CurveEditor";
import { ExportDialog } from "../components/ExportDialog";
import { Scopes } from "../components/Scopes";
import { VersionsPanel } from "../components/VersionsPanel";
import { orientedSize } from "../develop/geometry";
import { DevelopRenderer } from "../develop/renderer";
import type { ScopeData } from "../develop/scopes";
import {
  DEFAULT_SETTINGS,
  SLIDER_GROUPS,
  isDefault,
} from "../develop/settings";
import { loadEdit } from "../lib/edits";
import { getErrorMessage } from "../lib/errors";
import { downloadPreview, getPhoto } from "../lib/photos";
import type { Photo } from "../lib/photos";
import { useFit } from "../lib/useFit";
import { useDevelopStore } from "../store/developStore";
import { PresetsPanel } from "../components/PresetsPanel";
import { autoSettings } from "../develop/auto";
import { applyLook, lookOnly } from "../develop/looks";
import { useClipboardStore } from "../store/clipboardStore";
import { useToastStore } from "../store/toastStore";
import { ColorMixer } from "../components/ColorMixer";
import { ColorWheels } from "../components/ColorWheels";
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import { MaskOverlay } from "../components/MaskOverlay";
import { MasksPanel } from "../components/MasksPanel";
import type { Size } from "../develop/geometry";
import { DEFAULT_BRUSH } from "../develop/masks";
import type { BrushOptions } from "../develop/masks";
import { sampleColor } from "../develop/sample";
import { ShareDialog } from "../components/ShareDialog";
import { useTitle } from "../lib/useTitle";

type LoadState =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error"; message: string }
  | { status: "ready"; photo: Photo; bitmap: ImageBitmap };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement)
    return true;
  return target instanceof HTMLInputElement && target.type !== "range";
}

const PANEL_KEY = "develop-panel-width";
const PANEL_MIN = 320;
const PANEL_MAX = 620;
const PANEL_DEFAULT = 400;

/** Keeps the panel width between its limits, and never more than 60% of the window. */
function clampPanel(width: number): number {
  const room = Math.max(
    PANEL_MIN,
    Math.min(PANEL_MAX, window.innerWidth * 0.6),
  );
  return Math.round(Math.min(Math.max(width, PANEL_MIN), room));
}

function readPanelWidth(): number {
  try {
    const stored = Number(window.localStorage.getItem(PANEL_KEY));
    return Number.isFinite(stored) && stored > 0
      ? clampPanel(stored)
      : PANEL_DEFAULT;
  } catch {
    return PANEL_DEFAULT;
  }
}

export function DevelopPage() {
  const { photoId } = useParams<{ photoId: string }>();
  const navigate = useNavigate();
  const [load, setLoad] = useState<LoadState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [glError, setGlError] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const [scope, setScope] = useState<ScopeData | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [cropping, setCropping] = useState(false);
  const [ratio, setRatio] = useState<number | null>(null);
  const [rendererReady, setRendererReady] = useState(false);
  const [panelWidth, setPanelWidth] = useState(readPanelWidth);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<DevelopRenderer | null>(null);
  const [selectedMaskId, setSelectedMaskId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [painting, setPainting] = useState(false);
  const [showOverlay, setShowOverlay] = useState(false);
  const [brush, setBrush] = useState<BrushOptions>(DEFAULT_BRUSH);
  const [shareOpen, setShareOpen] = useState(false);

  const settings = useDevelopStore((state) => state.settings);
  const savedJson = useDevelopStore((state) => state.savedJson);
  const saving = useDevelopStore((state) => state.saving);
  const saveFailed = useDevelopStore((state) => state.saveFailed);
  const canUndo = useDevelopStore((state) => state.past.length > 0);
  const canRedo = useDevelopStore((state) => state.future.length > 0);
  const setValue = useDevelopStore((state) => state.setValue);
  const setCurve = useDevelopStore((state) => state.setCurve);
  const setCrop = useDevelopStore((state) => state.setCrop);
  const resetKey = useDevelopStore((state) => state.resetKey);
  const resetAll = useDevelopStore((state) => state.resetAll);
  const applySettings = useDevelopStore((state) => state.applySettings);
  const undo = useDevelopStore((state) => state.undo);
  const redo = useDevelopStore((state) => state.redo);
  const flush = useDevelopStore((state) => state.flush);
  const copied = useClipboardStore((state) => state.copied);
  const copiedFrom = useClipboardStore((state) => state.from);
  const copyLook = useClipboardStore((state) => state.copy);
  const push = useToastStore((state) => state.push);
  const setGrade = useDevelopStore((state) => state.setGrade);
  const setMix = useDevelopStore((state) => state.setMix);
  const resetGrading = useDevelopStore((state) => state.resetGrading);
  const resetMixer = useDevelopStore((state) => state.resetMixer);
  const setMask = useDevelopStore((state) => state.setMask);

  const invalidId = !photoId || !UUID.test(photoId);
  const view: LoadState = invalidId ? { status: "missing" } : load;
  useTitle(
    view.status === "ready" ? view.photo.title || "Untitled photo" : "Editor",
  );
  const readyBitmap = view.status === "ready" ? view.bitmap : null;
  const current = view.status === "ready" ? view.photo : null;
  const dirty =
    view.status === "ready" && JSON.stringify(settings) !== savedJson;
  // While comparing, the photo (and the scopes) show the original
  const shown = comparing ? DEFAULT_SETTINGS : settings;
  const editingCrop = cropping && !comparing;

  const selectedMask =
    settings.masks.find((mask) => mask.id === selectedMaskId) ?? null;
  // the red overlay shows while the "show mask" box is ticked, and always while painting
  const maskViewId =
    !comparing && !editingCrop && selectedMask && (showOverlay || painting)
      ? selectedMask.id
      : null;
  const sourceSize: Size = {
    width: readyBitmap?.width ?? current?.width ?? 3,
    height: readyBitmap?.height ?? current?.height ?? 2,
  };

  const handlePick = (u: number, v: number) => {
    if (!readyBitmap || !selectedMask) return;
    const [r, g, b] = sampleColor(readyBitmap, u, v);
    setMask(
      selectedMask.id,
      (m) => ({ ...m, range: { ...m.range, colorOn: true, r, g, b } }),
      "pick",
    );
    setPicking(false);
  };

  // The shape of the picture on screen: the whole frame while cropping, otherwise the cropped result
  const frame = orientedSize(
    current?.width ?? 3,
    current?.height ?? 2,
    settings.crop.quarter,
  );
  const shownFrame = orientedSize(
    current?.width ?? 3,
    current?.height ?? 2,
    shown.crop.quarter,
  );
  const displayAspect = editingCrop
    ? shownFrame.width / shownFrame.height
    : (shown.crop.w * shownFrame.width) / (shown.crop.h * shownFrame.height);
  const fit = useFit(displayAspect);

  // remember the panel width between visits
  useEffect(() => {
    try {
      window.localStorage.setItem(PANEL_KEY, String(panelWidth));
    } catch {
      // storage can be blocked, and the width is simply not remembered
    }
  }, [panelWidth]);

  const startPanelDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const movePanelDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      setPanelWidth(clampPanel(window.innerWidth - event.clientX));
    }
  };
  const keyPanel = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 48 : 16;
    if (event.key === "ArrowLeft")
      setPanelWidth((width) => clampPanel(width + step));
    else if (event.key === "ArrowRight")
      setPanelWidth((width) => clampPanel(width - step));
    else if (event.key === "Home") setPanelWidth(clampPanel(PANEL_MIN));
    else if (event.key === "End") setPanelWidth(clampPanel(PANEL_MAX));
    else return;
    event.preventDefault();
  };
  const getRenderer = useCallback(() => rendererRef.current, []);

  const handleAuto = () => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    // analyse the photo as it was shot (with the current crop), so pressing Auto twice gives the same result
    const measured = renderer.readScopes({
      ...DEFAULT_SETTINGS,
      crop: settings.crop,
    });
    applySettings({ ...settings, ...autoSettings(measured) });
    push("Auto settings applied. Press Ctrl+Z to undo.", "success");
  };

  const handleCopy = () => {
    copyLook(
      lookOnly(settings),
      view.status === "ready" ? view.photo.title || "Untitled photo" : "",
    );
    push("Edit copied. Open another photo and choose Paste edit.", "success");
  };

  const handlePaste = () => {
    if (!copied) return;
    applySettings(applyLook(copied, settings));
    push("Edit pasted. Press Ctrl+Z to undo.", "success");
  };

  // 1. Load the photo row, its saved edit, and the preview image
  useEffect(() => {
    if (!photoId || !UUID.test(photoId)) return;
    let cancelled = false;

    const run = async () => {
      try {
        const photo = await getPhoto(photoId);
        if (!photo) {
          if (!cancelled) setLoad({ status: "missing" });
          return;
        }
        const [blob, saved] = await Promise.all([
          downloadPreview(photo),
          loadEdit(photo.id),
        ]);
        const bitmap = await createImageBitmap(blob);
        if (cancelled) {
          bitmap.close();
          return;
        }
        useDevelopStore.getState().open(photo.id, saved);
        setLoad({ status: "ready", photo, bitmap });
      } catch (err) {
        if (!cancelled)
          setLoad({ status: "error", message: getErrorMessage(err) });
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [photoId, attempt]);

  // 2. Free the decoded image when it is no longer needed
  useEffect(() => {
    return () => {
      if (load.status === "ready") load.bitmap.close();
    };
  }, [load]);

  // 3. Set up the GPU renderer once the image is ready
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !readyBitmap) return;

    let renderer: DevelopRenderer | null = null;
    try {
      renderer = new DevelopRenderer(canvas, readyBitmap);
      rendererRef.current = renderer;
      renderer.render(useDevelopStore.getState().settings);
      setRendererReady(true);
    } catch (err) {
      setGlError(getErrorMessage(err));
    }
    return () => {
      renderer?.dispose();
      if (rendererRef.current === renderer) rendererRef.current = null;
      setRendererReady(false);
    };
  }, [readyBitmap]);

  useEffect(() => {
    setSelectedMaskId(null);
    setPicking(false);
  }, [photoId]);

  // 4. Redraw whenever a slider moves, the crop or a mask changes, or compare is held (once per frame at most)
  useEffect(() => {
    const frameId = requestAnimationFrame(() =>
      rendererRef.current?.render(shown, {
        showFrame: editingCrop,
        maskView: maskViewId,
      }),
    );
    return () => cancelAnimationFrame(frameId);
  }, [shown, editingCrop, maskViewId]);

  // 5. Refresh the histogram and waveform shortly after things settle
  useEffect(() => {
    const timeout = window.setTimeout(() => {
      const renderer = rendererRef.current;
      if (renderer) setScope(renderer.readScopes(shown));
    }, 100);
    return () => window.clearTimeout(timeout);
  }, [shown, readyBitmap]);

  // 6. Save pending changes when leaving the page
  useEffect(() => {
    return () => {
      void flush();
    };
  }, [flush]);

  // 7. Warn before closing the tab with unsaved changes
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // 8. Keyboard shortcuts: Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y, C for the crop tool, and hold \ to compare
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return;
      const modifier = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (modifier && key === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (modifier && key === "y") {
        event.preventDefault();
        redo();
      } else if (key === "c" && !modifier && !event.altKey) {
        setCropping((on) => !on);
      } else if (key === "o" && !modifier && !event.altKey) {
        setShowOverlay((on) => !on);
      } else if (event.key === "Escape") {
        setPicking(false);
      } else if (event.key === "\\" && !event.repeat) {
        setComparing(true);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === "\\") setComparing(false);
    };
    const onBlur = () => setComparing(false);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [undo, redo]);

  let saveLabel = "All changes saved";
  if (saveFailed) saveLabel = "Couldn't save changes";
  else if (saving) saveLabel = "Saving...";
  else if (dirty) saveLabel = "Unsaved changes";

  const retryLoad = () => {
    setLoad({ status: "loading" });
    setAttempt((value) => value + 1);
  };

  return (
    <div
      className="develop"
      style={{ "--panel-w": `${panelWidth}px` } as CSSProperties}
    >
      <section className="stage" aria-label="Photo preview">
        <div className="stage-bar">
          <Link className="back" to="/">
            ← Library
          </Link>
          <span className="stage-title">
            {view.status === "ready"
              ? view.photo.title || "Untitled photo"
              : ""}
          </span>

          {view.status === "ready" && (
            <>
              <div className="stage-tools">
                <button
                  className="ghost"
                  disabled={!canUndo}
                  onClick={undo}
                  title="Undo (Ctrl+Z)"
                >
                  Undo
                </button>
                <button
                  className="ghost"
                  disabled={!canRedo}
                  onClick={redo}
                  title="Redo (Ctrl+Shift+Z)"
                >
                  Redo
                </button>
                <button
                  type="button"
                  className="ghost compare-btn"
                  aria-pressed={comparing}
                  title="Hold to see the original (shortcut: \)"
                  onPointerDown={() => setComparing(true)}
                  onPointerUp={() => setComparing(false)}
                  onPointerLeave={() => setComparing(false)}
                  onPointerCancel={() => setComparing(false)}
                  onKeyDown={(event) => {
                    if (event.key === " " || event.key === "Enter") {
                      event.preventDefault();
                      setComparing(true);
                    }
                  }}
                  onKeyUp={(event) => {
                    if (event.key === " " || event.key === "Enter")
                      setComparing(false);
                  }}
                  onBlur={() => setComparing(false)}
                >
                  Hold to Compare
                </button>
              </div>
              <span
                className={saveFailed ? "save-state failed" : "save-state"}
                role="status"
              >
                {saveLabel}
                {saveFailed && (
                  <button className="ghost" onClick={() => void flush()}>
                    Retry
                  </button>
                )}
              </span>
              <button
                onClick={() => {
                  void flush();
                  setShareOpen(true);
                }}
              >
                Share
              </button>
              <button className="primary" onClick={() => setExportOpen(true)}>
                Export
              </button>
            </>
          )}
        </div>

        <div className="stage-canvas" ref={fit.ref}>
          {view.status === "loading" && (
            <div className="stage-status" role="status">
              <span className="spinner" aria-hidden="true" />
              <span className="visually-hidden">Loading Photo</span>
            </div>
          )}
          {view.status === "missing" && (
            <div className="state-card">
              <h2>Photo not Found</h2>
              <p>It may have been deleted, or it belongs to another account.</p>
              <button onClick={() => navigate("/")}>Back to library</button>
            </div>
          )}
          {view.status === "error" && (
            <div className="state-card" role="alert">
              <h2>Couldn't open this photo</h2>
              <p>{view.message}</p>
              <button onClick={retryLoad}>Try again</button>
            </div>
          )}
          {view.status === "ready" && glError && (
            <div className="state-card" role="alert">
              <h2>The editor can't start</h2>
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
                aria-label={`Preview of ${view.photo.title || "your photo"}`}
              />
              {editingCrop && (
                <CropOverlay
                  crop={settings.crop}
                  frame={frame}
                  ratio={ratio}
                  onChange={setCrop}
                />
              )}
              {!editingCrop && !comparing && selectedMask && (
                <MaskOverlay
                  mask={selectedMask}
                  crop={settings.crop}
                  size={sourceSize}
                  picking={picking}
                  brush={brush}
                  onPick={handlePick}
                  onPainting={setPainting}
                />
              )}
            </div>
          )}
          {comparing && <span className="compare-badge">Original</span>}
        </div>
      </section>

      <div
        className="panel-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the adjustments panel"
        aria-valuemin={PANEL_MIN}
        aria-valuemax={PANEL_MAX}
        aria-valuenow={panelWidth}
        tabIndex={0}
        onPointerDown={startPanelDrag}
        onPointerMove={movePanelDrag}
        onKeyDown={keyPanel}
        onDoubleClick={() => setPanelWidth(PANEL_DEFAULT)}
      />

      <aside className="adjust-panel" aria-label="Adjustments">
        {view.status === "ready" && (
          <>
            <Scopes data={scope} />
            <div className="panel-head">
              <h2>Basic</h2>
              <button
                className="ghost"
                disabled={isDefault(settings)}
                onClick={resetAll}
              >
                Reset All
              </button>
            </div>
            <div className="panel-tools">
              <button onClick={handleAuto} title="Set the basics automatically">
                Auto
              </button>
              <button onClick={handleCopy} title="Copy this photo's look">
                Copy Edit
              </button>
              <button
                onClick={handlePaste}
                disabled={!copied}
                title={
                  copied
                    ? `Paste the edit copied from ${copiedFrom || "another photo"}`
                    : "Copy an edit from a photo first"
                }
              >
                Paste Edit
              </button>
            </div>
            <details className="group" data-group="presets" open>
              <summary>Presets</summary>
              <div className="group-body">
                <PresetsPanel
                  photoId={view.photo.id}
                  settings={settings}
                  ready={rendererReady}
                  getRenderer={getRenderer}
                  onApply={applySettings}
                />
              </div>
            </details>
            <details className="group" data-group="crop" open>
              <summary>Crop and Rotate</summary>
              <div className="group-body">
                <CropPanel
                  crop={settings.crop}
                  frame={frame}
                  cropping={cropping}
                  ratio={ratio}
                  onCropping={setCropping}
                  onRatio={setRatio}
                  onChange={setCrop}
                />
              </div>
            </details>
            <details className="group" data-group="masks" open>
              <summary>Masks</summary>
              <div className="group-body">
                <MasksPanel
                  selectedId={selectedMaskId}
                  onSelect={setSelectedMaskId}
                  picking={picking}
                  onPicking={setPicking}
                  brush={brush}
                  onBrush={setBrush}
                  showOverlay={showOverlay}
                  onShowOverlay={setShowOverlay}
                />
              </div>
            </details>
            {SLIDER_GROUPS.map((group) => (
              <Fragment key={group.id}>
                <details className="group" data-group={group.id} open>
                  <summary>{group.title}</summary>
                  <div className="group-body">
                    {group.sliders.map((spec) => (
                      <AdjustSlider
                        key={spec.key}
                        spec={spec}
                        value={settings[spec.key]}
                        onChange={setValue}
                        onReset={resetKey}
                      />
                    ))}
                  </div>
                </details>
                {group.id === "color" && (
                  <>
                    <details className="group" data-group="grading" open>
                      <summary>Color Grading</summary>
                      <div className="group-body">
                        <ColorWheels
                          grading={settings.grading}
                          onGrade={setGrade}
                          onReset={resetGrading}
                        />
                      </div>
                    </details>
                    <details className="group" data-group="mixer" open>
                      <summary>Color Mixer</summary>
                      <div className="group-body">
                        <ColorMixer
                          mixer={settings.mixer}
                          onMix={setMix}
                          onReset={resetMixer}
                        />
                      </div>
                    </details>
                  </>
                )}
              </Fragment>
            ))}
            <details className="group" data-group="curves" open>
              <summary>Tone Curve</summary>
              <div className="group-body">
                <CurveEditor
                  curves={settings.curves}
                  scope={scope}
                  onChange={setCurve}
                />
              </div>
            </details>
            <details className="group" data-group="versions" open>
              <summary>Versions</summary>
              <div className="group-body">
                <VersionsPanel
                  photoId={view.photo.id}
                  current={settings}
                  onApply={applySettings}
                />
              </div>
            </details>
          </>
        )}
      </aside>
      {view.status === "ready" && (
        <ShareDialog
          photo={view.photo}
          open={shareOpen}
          onClose={() => setShareOpen(false)}
        />
      )}
      {view.status === "ready" && (
        <ExportDialog
          photo={view.photo}
          open={exportOpen}
          onClose={() => setExportOpen(false)}
        />
      )}
    </div>
  );
}
