"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ImagePlus, LoaderCircle, Search, X } from "lucide-react";
import {
  type DriveDoc,
  ApiError,
  adminFetch,
  authGetMeta,
} from "@/lib/api";
import { useFocusTrap } from "@/lib/use-focus-trap";

const IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
]);
const MAX_IMAGE_BYTES = 1_000_000;
const FILE_SECTIONS = ["papers", "primary", "books", "notes", "marking-keys"] as const;
type FileSection = (typeof FILE_SECTIONS)[number];
type SectionFilter = "all" | FileSection;

type UploadedBroadcastImage = {
  id: number;
  filename: string;
  content_type: string;
  size_bytes: number;
};

type BroadcastResult = {
  recipients: number;
  sent: number;
  failed: number;
  deferred: number;
};

type BroadcastFile = DriveDoc & { section: FileSection };

const SECTION_LABELS: Record<FileSection, string> = {
  papers: "Secondary Past Papers",
  primary: "Primary Papers",
  books: "Books",
  notes: "Notes",
  "marking-keys": "Marking Keys",
};

function errorText(error: unknown): string {
  // Used for uploads and file searches only — these are safe to retry and have
  // nothing to do with mass email delivery.
  if (error instanceof ApiError) {
    return error.timeout
      ? "The request timed out. Check your connection and try again."
      : error.message || "The request failed. Please try again.";
  }
  return "Could not reach the server. Check your connection and try again.";
}

function sendErrorText(error: unknown): string {
  // ANY failure of a mass-email request is ambiguous: the server may have
  // started mailing before the connection dropped. Never say "try again".
  const detail =
    error instanceof ApiError && error.message
      ? ` (${error.message})`
      : "";
  return `We can't confirm whether this send finished${detail}. Do not resend yet: the server may already have emailed recipients. There is no status page to check — confirm with your team before allowing another send, or everyone may be emailed twice.`;
}

function fileLabel(file: BroadcastFile): string {
  const category = file.category ? ` · ${file.category}` : "";
  return `${SECTION_LABELS[file.section]}${category} — ${file.name}`;
}

export function OwnerBroadcastPanel() {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [uploadedImage, setUploadedImage] = useState<UploadedBroadcastImage | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sectionFilter, setSectionFilter] = useState<SectionFilter>("all");
  const [fileSearchInput, setFileSearchInput] = useState("");
  const [fileSearch, setFileSearch] = useState("");
  const [files, setFiles] = useState<BroadcastFile[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [filesError, setFilesError] = useState("");
  const [selectedFile, setSelectedFile] = useState<BroadcastFile | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [sendBlocked, setSendBlocked] = useState(false);
  const [result, setResult] = useState<BroadcastResult | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const fileRequestRef = useRef(0);
  const confirmTrapRef = useFocusTrap(confirmOpen);

  useEffect(() => {
    const timer = setTimeout(() => setFileSearch(fileSearchInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [fileSearchInput]);

  useEffect(() => {
    if (!pickerOpen) return;
    let cancelled = false;
    const requestId = ++fileRequestRef.current;
    setFilesLoading(true);
    setFilesError("");

    const sections: readonly FileSection[] =
      sectionFilter === "all" ? FILE_SECTIONS : [sectionFilter];
    const loadSection = async (section: FileSection): Promise<BroadcastFile[]> => {
      const params = new URLSearchParams({
        section,
        sort: "name-asc",
        limit: "50",
        offset: "0",
      });
      if (fileSearch) params.set("q", fileSearch);
      const response = await authGetMeta<DriveDoc[]>(`/drive/papers?${params.toString()}`, {
        timeout: 45_000,
        attempts: 1,
      });
      return (Array.isArray(response.data) ? response.data : []).map((file) => ({
        ...file,
        section,
      }));
    };

    Promise.allSettled(sections.map(loadSection)).then((settled) => {
      if (cancelled || requestId !== fileRequestRef.current) return;
      const successful = settled.flatMap((entry) =>
        entry.status === "fulfilled" ? entry.value : [],
      );
      const failedCount = settled.filter((entry) => entry.status === "rejected").length;
      const unique = new Map<string, BroadcastFile>();
      for (const file of successful) unique.set(`${file.section}:${file.id}`, file);
      setFiles([...unique.values()]);
      if (successful.length === 0 && failedCount > 0) {
        const firstError = settled.find((entry) => entry.status === "rejected");
        setFilesError(firstError?.status === "rejected"
          ? errorText(firstError.reason)
          : "Could not load library files.");
      } else if (failedCount > 0) {
        setFilesError("Some library sections could not be loaded. You can still choose from the results shown.");
      }
      setFilesLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [pickerOpen, sectionFilter, fileSearch]);

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const selectedFileLabel = useMemo(
    () => (selectedFile ? fileLabel(selectedFile) : ""),
    [selectedFile],
  );

  const canSubmit =
    subject.trim().length > 0 &&
    subject.trim().length <= 150 &&
    !/[\r\n]/.test(subject) &&
    body.trim().length > 0 &&
    body.trim().length <= 10_000 &&
    !imageBusy &&
    !sending &&
    !sendBlocked;

  async function uploadImage(file: File | undefined) {
    if (!file) return;
    setImageError("");
    setSendError("");
    setResult(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl("");
    setUploadedImage(null);

    if (!IMAGE_TYPES.has(file.type)) {
      setImageError("Choose a PNG, JPEG, GIF, or WebP image.");
      if (uploadInputRef.current) uploadInputRef.current.value = "";
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setImageError("The image must be 1 MB or smaller.");
      if (uploadInputRef.current) uploadInputRef.current.value = "";
      return;
    }

    setImageBusy(true);
    try {
      const form = new FormData();
      form.append("file", file, file.name);
      const uploadResponse = await adminFetch("/admin/broadcast-image", {
        method: "POST",
        body: form,
        timeout: 30_000,
      });
      const uploaded = (await uploadResponse.json()) as UploadedBroadcastImage;
      if (!Number.isInteger(uploaded.id) || uploaded.id <= 0) {
        throw new Error("The server did not return a valid image id.");
      }
      setUploadedImage(uploaded);

      try {
        const previewResponse = await adminFetch(
          `/admin/broadcast-image/${encodeURIComponent(String(uploaded.id))}`,
          { timeout: 20_000 },
        );
        setPreviewUrl(URL.createObjectURL(await previewResponse.blob()));
      } catch {
        setImageError("Image uploaded, but its preview could not be loaded. It can still be attached to the announcement.");
      }
    } catch (error) {
      setImageError(errorText(error));
    } finally {
      setImageBusy(false);
      if (uploadInputRef.current) uploadInputRef.current.value = "";
    }
  }

  function removeImage() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl("");
    setUploadedImage(null);
    setImageError("");
    if (uploadInputRef.current) uploadInputRef.current.value = "";
  }

  async function sendAnnouncement() {
    if (!canSubmit) return;
    setSending(true);
    setSendError("");
    setSendBlocked(false);
    setResult(null);
    try {
      const payload: {
        subject: string;
        body: string;
        image_id?: number;
        file_id?: string;
      } = { subject: subject.trim(), body: body.trim() };
      if (uploadedImage) payload.image_id = uploadedImage.id;
      if (selectedFile) payload.file_id = selectedFile.id;

      // This is intentionally a single request: a timeout can occur after the
      // backend has already started mailing the recipients, so never retry it.
      const response = await adminFetch("/admin/email-broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        timeout: 180_000,
      });
      const responseBody = (await response.json()) as BroadcastResult;
      setResult({
        recipients: Number(responseBody.recipients) || 0,
        sent: Number(responseBody.sent) || 0,
        failed: Number(responseBody.failed) || 0,
        deferred: Number(responseBody.deferred) || 0,
      });
      setConfirmOpen(false);
    } catch (error) {
      setConfirmOpen(false);
      setSendBlocked(true);
      setSendError(sendErrorText(error));
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card stack-sm" aria-labelledby="ownerBroadcastTitle">
      <div>
        <h2 id="ownerBroadcastTitle">Email announcement</h2>
        <p className="hint">
          Send a plain-text message to all active users. The daily 500-email
          service limit is shared with signup and password-reset emails.
        </p>
      </div>

      <label className="lbl" htmlFor="broadcastSubject">Subject</label>
      <input
        id="broadcastSubject"
        className="inp"
        type="text"
        value={subject}
        required
        maxLength={150}
        onChange={(event) => setSubject(event.target.value)}
        placeholder="e.g. New books added to the library"
        aria-describedby="broadcastSubjectCount"
      />
      <p id="broadcastSubjectCount" className="hint" style={{ marginTop: -8 }}>
        {subject.length}/150 characters · one line
      </p>

      <label className="lbl" htmlFor="broadcastBody">Message</label>
      <textarea
        id="broadcastBody"
        className="inp"
        rows={7}
        required
        maxLength={10_000}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder="Write your announcement. Use a blank line between paragraphs."
        aria-describedby="broadcastBodyHelp"
        style={{ height: "auto", minHeight: 150, padding: 12, resize: "vertical" }}
      />
      <p id="broadcastBodyHelp" className="hint" style={{ marginTop: -8 }}>
        Plain text only · {body.length.toLocaleString()}/10,000 characters
      </p>

      <div className="card paper stack-sm" style={{ padding: 14 }}>
        <div className="row-between" style={{ alignItems: "flex-start", gap: 12 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Email image (optional)</h3>
            <p className="hint">PNG, JPEG, GIF, or WebP · maximum 1 MB</p>
          </div>
          <input
            ref={uploadInputRef}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            className="sr-only"
            aria-label="Choose an announcement image"
            disabled={imageBusy || sending}
            onChange={(event) => void uploadImage(event.target.files?.[0])}
          />
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={imageBusy || sending}
            onClick={() => uploadInputRef.current?.click()}
          >
            {imageBusy ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <ImagePlus size={16} aria-hidden="true" />}
            {imageBusy ? "Uploading…" : uploadedImage ? "Replace image" : "Choose image"}
          </button>
        </div>
        {uploadedImage && (
          <div className="row-wrap" style={{ alignItems: "flex-start", gap: 12 }}>
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewUrl}
                alt={`Preview of ${uploadedImage.filename}`}
                style={{ display: "block", maxWidth: "100%", width: 240, maxHeight: 180, objectFit: "contain", borderRadius: 10, border: "1px solid var(--line)" }}
              />
            ) : (
              <p className="hint">{uploadedImage.filename} uploaded</p>
            )}
            <button type="button" className="btn btn-danger-soft btn-sm" disabled={sending} onClick={removeImage} aria-label="Remove announcement image">
              <X size={16} aria-hidden="true" /> Remove
            </button>
          </div>
        )}
        {imageError && <p className="state alert" role="alert" style={{ margin: 0 }}>{imageError}</p>}
      </div>

      <div className="card paper stack-sm" style={{ padding: 14 }}>
        <div className="row-between" style={{ alignItems: "flex-start", gap: 12 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Library file (optional)</h3>
            <p className="hint">Link a file; PDFs may include a page preview in the email.</p>
          </div>
          {selectedFile ? (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setSelectedFile(null)} disabled={sending}>Remove file</button>
          ) : (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setPickerOpen((open) => !open)} disabled={sending}>
              {pickerOpen ? "Close picker" : "Choose library file"}
            </button>
          )}
        </div>
        {selectedFile && (
          <p className="hint" style={{ overflowWrap: "anywhere" }}>
            Selected: <strong>{selectedFileLabel}</strong>
          </p>
        )}
        {pickerOpen && !selectedFile && (
          <div className="stack-sm" aria-label="Choose a library file">
            <label className="lbl" htmlFor="broadcastFileSearch">Search library</label>
            <div className="relative">
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
              <input
                id="broadcastFileSearch"
                className="inp"
                value={fileSearchInput}
                onChange={(event) => setFileSearchInput(event.target.value)}
                placeholder="Search by file name…"
                style={{ paddingLeft: 38 }}
              />
            </div>
            <label className="lbl" htmlFor="broadcastFileSection">Section</label>
            <select id="broadcastFileSection" className="inp select-clean" value={sectionFilter} onChange={(event) => setSectionFilter(event.target.value as SectionFilter)}>
              <option value="all">All library sections</option>
              {FILE_SECTIONS.map((section) => <option key={section} value={section}>{SECTION_LABELS[section]}</option>)}
            </select>
            {filesLoading ? (
              <p role="status" className="hint">Loading library files…</p>
            ) : filesError ? (
              <p role="alert" className="state alert">{filesError}</p>
            ) : files.length === 0 ? (
              <p className="hint">No matching files found. Try another search or section.</p>
            ) : (
              <>
                <label className="lbl" htmlFor="broadcastFileSelect">Matching files ({files.length})</label>
                <select
                  id="broadcastFileSelect"
                  className="inp"
                  size={Math.min(8, Math.max(3, files.length))}
                  value=""
                  onChange={(event) => {
                    const file = files.find((entry) => `${entry.section}:${entry.id}` === event.target.value);
                    if (file) {
                      setSelectedFile(file);
                      setPickerOpen(false);
                    }
                  }}
                >
                  <option value="" disabled>Choose a file…</option>
                  {files.map((file) => (
                    <option key={`${file.section}:${file.id}`} value={`${file.section}:${file.id}`}>
                      {fileLabel(file)}
                    </option>
                  ))}
                </select>
              </>
            )}
            <p className="hint">Showing the first 50 matches for each selected section.</p>
          </div>
        )}
      </div>

      {result && (
        <div className={result.deferred > 0 || result.failed > 0 ? "state warn" : "state ok"} role="status">
          <strong>Broadcast finished</strong>
          <p style={{ margin: "4px 0 0" }}>
            Sent to {result.sent} of {result.recipients} recipients · {result.failed} failed · {result.deferred} held back
          </p>
          {result.deferred > 0 && <p style={{ margin: "4px 0 0" }}>The remaining emails were held back by today&apos;s shared sending limit. Do not resend unless you intend to email everyone again.</p>}
        </div>
      )}

      {sendBlocked && (
        <div className="stack-sm" role="status" style={{ borderLeft: "3px solid var(--danger)", paddingLeft: 12 }}>
          <p className="hint" style={{ color: "var(--danger)" }}>{sendError}</p>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ alignSelf: "flex-start" }}
            onClick={() => { setSendBlocked(false); setSendError(""); }}
          >
            I checked — allow another send
          </button>
        </div>
      )}

      <div className="row-wrap" style={{ justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <p className="hint" style={{ maxWidth: 500 }}>
          Sending is irreversible. There is no per-user send history, so a later resend contacts everyone again. The daily limit of 500 emails is shared with signup and reset messages.
        </p>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          style={{ minHeight: 46, paddingInline: 20 }}
          disabled={!canSubmit || imageBusy}
          onClick={() => { setSendError(""); setConfirmOpen(true); }}
        >
          Send announcement
        </button>
      </div>

      <AnimatePresence>
        {confirmOpen && (
          <div className="modal-wrap" role="dialog" aria-modal="true" aria-labelledby="broadcastConfirmTitle">
            <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => { if (!sending) setConfirmOpen(false); }} />
            <motion.div
              ref={confirmTrapRef}
              tabIndex={-1}
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="modal-sheet"
            >
              <div className="modal-head">
                <h2 id="broadcastConfirmTitle">Send this email to all active users?</h2>
                <button type="button" className="modal-close" aria-label="Close" disabled={sending} onClick={() => setConfirmOpen(false)}><X size={17} aria-hidden="true" /></button>
              </div>
              <div className="modal-body">
                <p className="modal-text"><strong>This cannot be undone.</strong> The email is sent to every active user with an email address, except you.</p>
                <p className="modal-text">There is no per-user send tracking. Sending again later will email everyone again, including previous recipients.</p>
                <p className="modal-text">The daily 500-email limit is shared with signup codes and password resets. Any remaining recipients may be held back when today&apos;s limit is reached.</p>
                <p className="modal-text"><strong>Subject:</strong> {subject.trim()}</p>
              </div>
              <div className="modal-actions">
                <button type="button" className="btn btn-outline" disabled={sending} onClick={() => setConfirmOpen(false)}>Cancel</button>
                <button type="button" className="btn btn-danger" disabled={sending} onClick={() => void sendAnnouncement()}>
                  {sending ? <><LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> Sending…</> : "Confirm and send"}
                </button>
              </div>
              {sending && <p role="status" className="hint">Sending… this can take a minute on a large user list. Please keep this page open.</p>}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </section>
  );
}
