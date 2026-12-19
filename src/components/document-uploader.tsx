"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

type UploadStage = "uploading" | "extracting" | "cleaning" | "chunking" | "saving" | "indexing";
type UploadedDocument = { chunkCount: number; parentChunkCount?: number; indexStatus?: string; indexError?: string | null };
type UploadResult = { fileName: string; ok: boolean; document?: UploadedDocument; error?: { message: string } };
type UploadCompletion = { results: UploadResult[]; succeeded: number; failed: number };
type UploadEvent =
  | { type: "stage"; fileIndex: number; fileName: string; stage: Exclude<UploadStage, "uploading">; total: number }
  | { type: "file-result"; fileIndex: number; result: UploadResult }
  | { type: "complete"; data: UploadCompletion };

const STAGE_LABELS: Record<UploadStage, string> = {
  uploading: "Uploading",
  extracting: "Extracting",
  cleaning: "Cleaning",
  chunking: "Chunking",
  saving: "Saving",
  indexing: "Indexing",
};

export function DocumentUploader() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [stage, setStage] = useState<UploadStage>("uploading");
  const [activeFileIndex, setActiveFileIndex] = useState<number | null>(null);
  const [fileStages, setFileStages] = useState<Record<number, string>>({});

  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const files = Array.from(input.current?.files ?? []);
    if (!files.length) { setMessage("Choose one or more files first."); return; }

    setSelectedFiles(files);
    setStage("uploading");
    setActiveFileIndex(null);
    setFileStages(Object.fromEntries(files.map((_, index) => [index, "Uploading"] satisfies [number, string])));
    setBusy(true);
    setMessage("");

    try {
      const preparedResponse = await fetch("/api/v1/documents/upload-targets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ files: files.map((file) => ({ name: file.name, size: file.size })) }),
      });
      const preparedText = await preparedResponse.text();
      let preparedPayload: { data?: { mode?: "local" | "tigris"; uploads?: Array<{ documentId: string; fileName: string; size: number; objectKey: string; uploadUrl: string; contentType: string }> }; error?: { message?: string } };
      try { preparedPayload = JSON.parse(preparedText); }
      catch { throw new Error(`Upload setup returned an unreadable response (HTTP ${preparedResponse.status}). Restart the app and check the server terminal.`); }
      if (!preparedResponse.ok) throw new Error(preparedPayload.error?.message ?? `Upload setup failed (HTTP ${preparedResponse.status}).`);

      const completedResults: UploadResult[] = [];
      if (preparedPayload.data?.mode === "tigris" && preparedPayload.data.uploads?.length === files.length) {
        const uploads = preparedPayload.data.uploads;
        for (const [index, file] of files.entries()) {
          setActiveFileIndex(index);
          setStage("uploading");
          setFileStages((current) => ({ ...current, [index]: "Uploading" }));
          try {
            const uploadResponse = await fetch(uploads[index].uploadUrl, {
              method: "PUT",
              headers: { "Content-Type": uploads[index].contentType },
              body: file,
            });
            if (!uploadResponse.ok) throw new Error(`Secure storage rejected this file (HTTP ${uploadResponse.status}). Check the Tigris bucket CORS settings and retry.`);
            setFileStages((current) => ({ ...current, [index]: "Uploaded" }));

            // Finalize one file per function request so a batch cannot exceed Vercel's
            // function duration limit just because several files were selected.
            const response = await fetch("/api/v1/documents", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ uploads: [
                { documentId: uploads[index].documentId, fileName: uploads[index].fileName, size: uploads[index].size, objectKey: uploads[index].objectKey },
              ] }),
            });
            const completed = await consumeProcessingResponse(response, index);
            completedResults.push(...completed.results);
          } catch (error) {
            const message = error instanceof Error ? error.message : "Upload failed.";
            setFileStages((current) => ({ ...current, [index]: "Failed" }));
            completedResults.push({ fileName: file.name, ok: false, error: { message } });
          }
        }
      } else if (preparedPayload.data?.mode === "local") {
        const data = new FormData();
        files.forEach((file) => data.append("files", file));
        const response = await fetch("/api/v1/documents", { method: "POST", body: data });
        const completed = await consumeProcessingResponse(response, 0);
        completedResults.push(...completed.results);
      } else {
        throw new Error("The server returned an incomplete upload setup. Restart the app and retry.");
      }

      const succeeded = completedResults.filter((result) => result.ok).length;
      const failed = completedResults.length - succeeded;
      const summary = completedResults.map((result) => result.ok
        ? `✓ ${result.fileName}: ${result.document?.chunkCount ?? 0} searchable passages from ${result.document?.parentChunkCount ?? 0} context groups · ${result.document?.indexStatus === "READY" ? "indexed" : result.document?.indexStatus === "FAILED" ? `index failed: ${result.document.indexError ?? "retry from the document list"}` : "needs indexing before search"}`
        : `✕ ${result.fileName}: ${result.error?.message ?? "processing failed"}`)
        .join("\n");
      setMessage(`${succeeded} uploaded · ${failed} failed${summary ? `\n${summary}` : ""}`);
      if (succeeded > 0) {
        if (input.current) input.current.value = "";
        router.refresh();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setBusy(false);
      setActiveFileIndex(null);
    }

    async function consumeProcessingResponse(response: Response, fileIndexOffset: number): Promise<UploadCompletion> {
      const contentType = response.headers.get("content-type") ?? "";
      if (!response.ok || !contentType.includes("application/x-ndjson")) {
        const text = await response.text();
        let payload: { error?: { message?: string } } = {};
        try { payload = JSON.parse(text) as { error?: { message?: string } }; }
        catch { throw new Error(`Server returned an unreadable response (HTTP ${response.status}). Restart the app and check the server terminal for the error.`); }
        throw new Error(payload.error?.message ?? `Upload failed (HTTP ${response.status}).`);
      }

      if (!response.body) throw new Error("The server closed the processing stream unexpectedly. Retry the upload.");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const completion: { value: UploadCompletion | null } = { value: null };

      const handleEvent = (line: string) => {
        if (!line.trim()) return;
        const update = JSON.parse(line) as UploadEvent;
        if (update.type === "stage") {
          setStage(update.stage);
          const fileIndex = update.fileIndex + fileIndexOffset;
          setActiveFileIndex(fileIndex);
          setFileStages((current) => ({ ...current, [fileIndex]: STAGE_LABELS[update.stage] }));
        } else if (update.type === "file-result") {
          const resultStage = !update.result.ok
            ? "Failed"
            : update.result.document?.indexStatus === "READY"
              ? "Searchable"
              : update.result.document?.indexStatus === "FAILED"
                ? "Index failed"
                : "Needs indexing";
          const fileIndex = update.fileIndex + fileIndexOffset;
          setFileStages((current) => ({ ...current, [fileIndex]: resultStage }));
        } else if (update.type === "complete") {
          completion.value = update.data;
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        let newline = buffer.indexOf("\n");
        while (newline !== -1) {
          handleEvent(buffer.slice(0, newline));
          buffer = buffer.slice(newline + 1);
          newline = buffer.indexOf("\n");
        }
        if (done) break;
      }
      if (buffer.trim()) handleEvent(buffer);
      if (!completion.value) throw new Error("The processing stream ended before it returned the upload results. Retry the upload.");
      return completion.value;
    }
  }

  const activeFileName = activeFileIndex === null ? null : selectedFiles[activeFileIndex]?.name;
  const currentPhaseLabel = `${STAGE_LABELS[stage]}${activeFileIndex === null ? "…" : ` · ${activeFileIndex + 1}/${selectedFiles.length}`}`;

  return <form className="upload-form" onSubmit={upload}>
    <input ref={input} type="file" multiple disabled={busy} accept=".pdf,.docx,.md,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/markdown,text/plain" aria-label="Select multiple PDF, DOCX, Markdown, or text files" onChange={(event) => { setSelectedFiles(Array.from(event.target.files ?? [])); setMessage(""); }} />
    <button className="button primary upload-submit-button" disabled={busy} type="submit" aria-label={busy ? currentPhaseLabel : undefined} aria-busy={busy}>{busy ? currentPhaseLabel : "＋ Add document"}</button>
    <span className="upload-hint">PDF, DOCX, MD, or TXT · up to 10 files · 20 MiB each · 100 MiB total</span>
    {busy && <div className="upload-progress" aria-busy="true">
      <p className="upload-phase-label" role="status" aria-live="polite">{activeFileName ? `${activeFileName} · ${STAGE_LABELS[stage]}` : `Uploading ${selectedFiles.length} document${selectedFiles.length === 1 ? "" : "s"}`}</p>
      <div className="progress-track" role="progressbar" aria-label="Document processing progress" aria-valuetext={STAGE_LABELS[stage]}><span /></div>
      <div className="upload-file-stages" aria-label="Per-document processing stages">
        {selectedFiles.map((file, index) => <div className="upload-file-stage" key={`${file.name}-${file.size}-${index}`}>
          <b title={file.name}>{file.name}</b><small>{fileStages[index] ?? "Queued"}</small>
        </div>)}
      </div>
    </div>}
    {message && <p className="upload-message" role="status">{message}</p>}
  </form>;
}
