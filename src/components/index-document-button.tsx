"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function IndexDocumentButton({ documentId, status, compact = false }: { documentId: string; status?: string; compact?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const searchable = status === "READY";
  const indexing = status === "INDEXING" || busy;

  async function indexDocument() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/v1/documents/${encodeURIComponent(documentId)}/index`, { method: "POST" });
      const text = await response.text();
      let payload: { error?: { message?: string } };
      try { payload = JSON.parse(text); }
      catch { throw new Error(`Server returned an unreadable response (HTTP ${response.status}).`); }
      if (!response.ok) throw new Error(payload.error?.message ?? "Document could not be indexed.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Document could not be indexed.");
    } finally { setBusy(false); }
  }

  return <div className={`index-document-control${compact ? " compact" : ""}`}>
    <span className={`status-badge ${searchable ? "ready" : status === "FAILED" ? "failed" : "processing"}`}>
      {searchable ? "Searchable" : indexing ? "Indexing" : status === "FAILED" ? "Index failed" : "Needs indexing"}
    </span>
    {!searchable && <button className="button secondary" type="button" disabled={busy || status === "INDEXING"} onClick={indexDocument}>
      {busy ? "Indexing…" : status === "FAILED" ? "Retry index" : "Index"}
    </button>}
    {error && <span className="index-error" role="alert">{error}</span>}
  </div>;
}
