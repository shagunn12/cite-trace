"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function DocumentActions({ documentId, fileName, compact = false }: { documentId: string; fileName: string; compact?: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function removeDocument() {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/v1/documents/${encodeURIComponent(documentId)}`, { method: "DELETE" });
      const body = await response.text();
      let payload: { error?: { message?: string } };
      try { payload = JSON.parse(body); }
      catch { throw new Error(`The server returned an unreadable response (HTTP ${response.status}).`); }
      if (!response.ok) throw new Error(payload.error?.message ?? "Document could not be deleted.");
      router.push("/workspace");
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Document could not be deleted."); }
    finally { setBusy(false); }
  }

  return <div className={`document-actions${compact ? " compact" : ""}`}>
    {!confirming ? <button className="button danger" type="button" onClick={() => setConfirming(true)}>Delete document</button> : <div className="delete-confirm" role="group" aria-label={`Confirm deletion of ${fileName}`}>
      <span>Delete this file and its extracted passages?</span>
      <button className="button danger delete-submit-button" type="button" disabled={busy} onClick={removeDocument} aria-label={busy ? "Deleting document" : undefined} aria-busy={busy}>{busy ? <><span className="shimmer-block button-loading-shimmer" aria-hidden="true" /><span className="sr-only">Deleting document</span></> : "Confirm delete"}</button>
      <button className="button secondary" type="button" disabled={busy} onClick={() => setConfirming(false)}>Cancel</button>
    </div>}
    {error && <p className="delete-error" role="alert">{error}</p>}
  </div>;
}
