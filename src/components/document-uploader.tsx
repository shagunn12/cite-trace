"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

export function DocumentUploader() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const files = Array.from(input.current?.files ?? []);
    if (!files.length) { setMessage("Choose one or more files first."); return; }
    setBusy(true); setMessage("");
    const data = new FormData(); files.forEach((file) => data.append("files", file));
    try {
      const response = await fetch("/api/v1/documents", { method: "POST", body: data });
      const body = await response.text();
      let payload: { data?: { results?: Array<{ fileName: string; ok: boolean; document?: { chunkCount: number; parentChunkCount?: number; indexStatus?: string }; error?: { message: string } }>; succeeded?: number; failed?: number }; error?: { message?: string } };
      try { payload = JSON.parse(body); }
      catch { throw new Error(`Server returned an unreadable response (HTTP ${response.status}). Restart the app and check the server terminal for the error.`); }
      if (!response.ok && !payload.data?.results) throw new Error(payload.error?.message ?? `Upload failed (HTTP ${response.status}).`);
      const results = payload.data?.results ?? [];
      const summary = results.map((result) => result.ok ? `✓ ${result.fileName}: ${result.document?.chunkCount ?? 0} searchable passages from ${result.document?.parentChunkCount ?? 0} context groups · ${result.document?.indexStatus === "READY" ? "indexed" : result.document?.indexStatus === "FAILED" ? "index failed; retry from the document list" : "needs indexing before search"}` : `✕ ${result.fileName}: ${result.error?.message ?? "processing failed"}`).join("\n");
      setMessage(`${payload.data?.succeeded ?? 0} uploaded · ${payload.data?.failed ?? 0} failed${summary ? `\n${summary}` : ""}`);
      if ((payload.data?.succeeded ?? 0) > 0) {
        if (input.current) input.current.value = "";
        router.refresh();
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Upload failed."); }
    finally { setBusy(false); }
  }
  return <form className="upload-form" onSubmit={upload}>
    <input ref={input} type="file" multiple accept=".pdf,.docx,.md,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/markdown,text/plain" aria-label="Select multiple PDF, DOCX, Markdown, or text files" onChange={(event) => { setSelectedFiles(Array.from(event.target.files ?? [])); setMessage(""); }} />
    <button className="button primary upload-submit-button" disabled={busy} type="submit" aria-label={busy ? "Processing selected documents" : undefined} aria-busy={busy}>{busy ? <><span className="shimmer-block button-loading-shimmer" aria-hidden="true" /><span className="sr-only">Processing selected documents</span></> : "＋ Add document"}</button>
    <span className="upload-hint">PDF, DOCX, MD, or TXT · up to 10 files · 20 MiB each · 100 MiB total</span>
    {busy && <div className="upload-progress" role="status" aria-label={`Processing ${selectedFiles.length} selected document${selectedFiles.length === 1 ? "" : "s"}`} aria-busy="true">
      <div className="progress-track" role="progressbar" aria-label="Upload and document processing" aria-valuetext="Upload and processing in progress"><span /></div>
      <div className="upload-skeleton-list">{selectedFiles.map((file) => <div className="upload-skeleton-row" key={`${file.name}-${file.size}`}><span className="skeleton-file"/><span className="skeleton-copy"><i/><i/></span><span className="skeleton-status"/></div>)}</div>
    </div>}
    {message && <p className="upload-message" role="status">{message}</p>}
  </form>;
}
