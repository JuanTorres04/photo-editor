import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { getErrorMessage } from "../lib/errors";
import type { Photo } from "../lib/photos";
import {
  EXPIRY_OPTIONS,
  createShare,
  deleteShare,
  linkState,
  listShares,
  revokeShare,
  setShareDownload,
  shareUrl,
} from "../lib/share";
import type { ShareLink } from "../lib/share";
import { useToastStore } from "../store/toastStore";

interface ShareDialogProps {
  photo: Photo;
  open: boolean;
  onClose: () => void;
}

const dateOnly = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

const dateAndTime = (iso: string): string =>
  new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

export function ShareDialog({ photo, open, onClose }: ShareDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const push = useToastStore((state) => state.push);
  const [links, setLinks] = useState<ShareLink[] | null>(null);
  const [expiry, setExpiry] = useState("7");
  const [allowDownload, setAllowDownload] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // load this photo's links each time the dialog opens
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    listShares(photo.id)
      .then((rows) => {
        if (!cancelled) setLinks(rows);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLinks([]);
        push(getErrorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [open, photo.id, push]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      push(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const option = EXPIRY_OPTIONS.find((item) => item.id === expiry);
    if (!option) return;
    void run(async () => {
      const link = await createShare(photo.id, option.days, allowDownload);
      setLinks((previous) => [link, ...(previous ?? [])]);
      push("Link created. Copy it and send it to anyone.", "success");
    });
  };

  const copy = async (link: ShareLink) => {
    try {
      await navigator.clipboard.writeText(shareUrl(link.token));
      push("Link copied.", "success");
    } catch {
      push("Couldn't copy automatically. Select the link and copy it by hand.");
    }
  };

  const toggleDownloads = (link: ShareLink) =>
    void run(async () => {
      const updated = await setShareDownload(link.token, !link.allow_download);
      setLinks((previous) =>
        (previous ?? []).map((item) =>
          item.token === link.token ? updated : item,
        ),
      );
      push(
        updated.allow_download
          ? "Downloads are on for this link."
          : "Downloads are off for this link.",
        "success",
      );
    });

  const turnOff = (link: ShareLink) =>
    void run(async () => {
      const updated = await revokeShare(link.token);
      setLinks((previous) =>
        (previous ?? []).map((item) =>
          item.token === link.token ? updated : item,
        ),
      );
      push("Link turned off. It no longer works.", "success");
    });

  const remove = (link: ShareLink) =>
    void run(async () => {
      await deleteShare(link.token);
      setLinks((previous) =>
        (previous ?? []).filter((item) => item.token !== link.token),
      );
    });

  return (
    <dialog
      ref={ref}
      className="share-dialog"
      aria-labelledby="share-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <h2 id="share-title">Share this photo</h2>
      <p>
        Anyone with a link can view this photo with your edits applied. They
        can't see your original file or any of your other photos, and they don't
        need an account. The link always shows your latest saved edit, and you
        can turn it off at any time.
      </p>

      <form className="share-form" onSubmit={handleCreate}>
        <label htmlFor="share-expiry">Link works for</label>
        <select
          id="share-expiry"
          value={expiry}
          onChange={(event) => setExpiry(event.target.value)}
          disabled={busy}
        >
          {EXPIRY_OPTIONS.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
        <label className="check">
          <input
            type="checkbox"
            checked={allowDownload}
            disabled={busy}
            onChange={(event) => setAllowDownload(event.target.checked)}
          />
          Let people download it
        </label>
        <button type="submit" className="primary" disabled={busy}>
          Create link
        </button>
      </form>
      <p className="muted">
        Downloads adds a Download button to the shared page so people can save a copy.
      </p>

      {links === null && <p className="muted">Loading...</p>}
      {links !== null && links.length === 0 && (
        <p className="muted">No links yet.</p>
      )}
      {links !== null && links.length > 0 && (
        <ul className="share-list">
          {links.map((link) => {
            const state = linkState(link);
            return (
              <li key={link.token} className="share-row">
                <div className="share-head">
                  <span className={`share-state ${state}`}>
                    {state === "active"
                      ? "Active"
                      : state === "expired"
                        ? "Expired"
                        : "Turned off"}
                  </span>
                  <span className="share-meta">
                    Created {dateOnly(link.created_at)} ·{" "}
                    {link.expires_at
                      ? `${state === "expired" ? "expired" : "expires"} ${dateAndTime(link.expires_at)}`
                      : "never expires"}{" "}
                    · downloads {link.allow_download ? "on" : "off"}
                  </span>
                </div>
                {state === "active" && (
                  <div className="share-url">
                    <input
                      readOnly
                      aria-label="Share link"
                      value={shareUrl(link.token)}
                      onFocus={(event) => event.currentTarget.select()}
                    />
                    <button type="button" onClick={() => void copy(link)}>
                      Copy
                    </button>
                  </div>
                )}
                <div className="share-actions">
                  {state === "active" && (
                    <a
                      className="button-link"
                      href={shareUrl(link.token)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open
                    </a>
                  )}
                  {state === "active" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => toggleDownloads(link)}
                    >
                      {link.allow_download
                        ? "Turn downloads off"
                        : "Turn downloads on"}
                    </button>
                  )}
                  {state === "active" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => turnOff(link)}
                    >
                      Turn off
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="ghost"
                      disabled={busy}
                      onClick={() => remove(link)}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="dialog-actions">
        <button type="button" onClick={onClose} disabled={busy}>
          Done
        </button>
      </div>
    </dialog>
  );
}
