import { createHash, randomUUID } from "node:crypto";
import { unlink } from "node:fs/promises";
import { getServerSession } from "@/lib/server-session";
import { chunkPages, cleanExtractedPages, getFileType, MAX_UPLOAD_BYTES, safeDisplayName, storeOriginal, verifyAndExtract } from "@/lib/ingestion";
import { getDatabase } from "@/lib/mongodb";
import type { Document as MongoDocument } from "mongodb";
import { connection } from "next/server";
import { deleteQdrantDocument, indexDocumentChunks, vectorServicesConfigured, VectorServiceError } from "@/lib/vector-index";
import { cleanupPendingObject, deleteStoredObject, isOwnedPendingObject, objectStorageMode, promoteUploadedObject, readUploadedObject } from "@/lib/object-storage";
interface AppDbDocument extends MongoDocument { _id: string }
const MAX_BATCH_BYTES = 100 * 1024 * 1024;
const MAX_MULTIPART_BODY_BYTES = MAX_BATCH_BYTES + 1024 * 1024;
export const maxDuration = 300;
type IngestionStage = "extracting" | "cleaning" | "chunking" | "saving" | "indexing";
type UploadDocumentResult = Awaited<ReturnType<typeof ingestOne>>;
type UploadResult = { fileName: string; ok: true; document: UploadDocumentResult } | { fileName: string; ok: false; error: { code: string; message: string } };
type UploadTask = { fileName: string; size: number; documentId?: string; pendingObjectKey?: string; load: () => Promise<File> };

export async function GET() {
  await connection();
  const session = await getServerSession();
  if (!session) return Response.json({ error: { code: "UNAUTHORIZED", message: "Sign in to view documents." } }, { status: 401 });
  try {
    const db = await getDatabase();
    const documents = await db.collection("documents").find({ ownerId: session.user.id }, { projection: { objectKey: 0, absolutePath: 0 } }).sort({ createdAt: -1 }).limit(100).toArray();
    return Response.json({ data: documents.map((doc) => ({ ...doc, id: doc._id.toString(), _id: undefined })) });
  } catch {
    return Response.json({ error: { code: "SERVICE_UNAVAILABLE", message: "Document storage is not available." } }, { status: 503 });
  }
}

export async function POST(request: Request) {
  await connection();
  let session: Awaited<ReturnType<typeof getServerSession>>;
  try { session = await getServerSession(); }
  catch { return Response.json({ error: { code: "AUTH_UNAVAILABLE", message: "Authentication could not be reached. Check MongoDB and restart the server." } }, { status: 503 }); }
  if (!session) return Response.json({ error: { code: "UNAUTHORIZED", message: "Sign in to upload documents." } }, { status: 401 });
  let storageMode: "local" | "tigris";
  try { storageMode = objectStorageMode(); }
  catch { return Response.json({ error: { code: "HOSTED_STORAGE_NOT_CONFIGURED", message: "Tigris storage is required for hosted uploads. Configure the Tigris storage variables, then redeploy." } }, { status: 503 }); }
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_MULTIPART_BODY_BYTES) return Response.json({ error: { code: "BATCH_TOO_LARGE", message: "A batch can contain up to 100 MiB total." } }, { status: 413 });

  const contentType = request.headers.get("content-type") ?? "";
  let tasks: UploadTask[];
  if (contentType.includes("application/json")) {
    if (storageMode !== "tigris") return Response.json({ error: { code: "DIRECT_UPLOAD_UNAVAILABLE", message: "Direct-to-Tigris uploads are not configured." } }, { status: 503 });
    let parsed: unknown;
    try { parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await readBodyWithLimit(request, 32 * 1024))); }
    catch (error) {
      if (error instanceof Error && error.message === "BODY_TOO_LARGE") return Response.json({ error: { code: "REQUEST_TOO_LARGE", message: "Upload metadata is too large." } }, { status: 413 });
      return Response.json({ error: { code: "INVALID_JSON", message: "Send valid upload metadata." } }, { status: 400 });
    }
    const uploads = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as { uploads?: unknown }).uploads : null;
    if (!Array.isArray(uploads) || uploads.length < 1 || uploads.length > 10) return Response.json({ error: { code: "INVALID_UPLOADS", message: "Upload between 1 and 10 files at a time." } }, { status: 400 });
    const validated: UploadTask[] = [];
    for (const upload of uploads as Array<{ documentId?: unknown; fileName?: unknown; size?: unknown; objectKey?: unknown }>) {
      if (typeof upload.fileName !== "string" || typeof upload.documentId !== "string" || !/^[0-9a-f-]{36}$/i.test(upload.documentId) || typeof upload.size !== "number" || !Number.isSafeInteger(upload.size) || upload.size < 1 || upload.size > MAX_UPLOAD_BYTES || typeof upload.objectKey !== "string" || !isOwnedPendingObject(session.user.id, upload.documentId, upload.objectKey)) {
        return Response.json({ error: { code: "INVALID_UPLOAD", message: "One of the prepared uploads is invalid. Select the files again." } }, { status: 400 });
      }
      const fileName = safeDisplayName(upload.fileName);
      const type = getFileType(fileName);
      if (!type) return Response.json({ error: { code: "UNSUPPORTED_FILE_TYPE", message: "Upload a PDF, DOCX, Markdown, or TXT file." } }, { status: 415 });
      validated.push({
        fileName,
        size: upload.size,
        documentId: upload.documentId,
        pendingObjectKey: upload.objectKey,
        load: async () => new File([await readUploadedObject(upload.objectKey as string, upload.size as number)], fileName, { type: type.mediaType }),
      });
    }
    tasks = validated;
  } else {
    if (storageMode !== "local") return Response.json({ error: { code: "DIRECT_UPLOAD_REQUIRED", message: "Upload files through the secure direct-to-Tigris flow." } }, { status: 400 });
    let body: Uint8Array;
    try { body = await readBodyWithLimit(request, MAX_MULTIPART_BODY_BYTES); }
    catch (error) {
      if (error instanceof Error && error.message === "BODY_TOO_LARGE") return Response.json({ error: { code: "BATCH_TOO_LARGE", message: "A batch can contain up to 100 MiB total." } }, { status: 413 });
      return Response.json({ error: { code: "INVALID_MULTIPART", message: "Choose a valid file to upload." } }, { status: 400 });
    }

    let form: FormData;
    try {
      const headers = new Headers(request.headers);
      headers.delete("content-length");
      form = await new Request(request.url, { method: "POST", headers, body: Buffer.from(body) }).formData();
    } catch { return Response.json({ error: { code: "INVALID_MULTIPART", message: "Choose a valid file to upload." } }, { status: 400 }); }
    const files = [...form.getAll("files"), ...form.getAll("file")].filter((item): item is File => item instanceof File && item.size > 0);
    if (!files.length) return Response.json({ error: { code: "FILE_REQUIRED", message: "Choose one or more files to upload." } }, { status: 400 });
    if (files.length > 10) return Response.json({ error: { code: "TOO_MANY_FILES", message: "Upload up to 10 files at a time." } }, { status: 400 });
    tasks = files.map((file) => ({ fileName: safeDisplayName(file.name), size: file.size, load: async () => file }));
  }
  const totalBytes = tasks.reduce((sum, task) => sum + task.size, 0);
  if (totalBytes > MAX_BATCH_BYTES) return Response.json({ error: { code: "BATCH_TOO_LARGE", message: "A batch can contain up to 100 MiB total." } }, { status: 413 });
  const ownerId = session.user.id;
  const encoder = new TextEncoder();
  let disconnected = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit = (event: Record<string, unknown>) => {
        if (disconnected) return;
        try { controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`)); }
        catch { disconnected = true; }
      };

      void (async () => {
        const results: UploadResult[] = [];
        for (const [fileIndex, task] of tasks.entries()) {
          const fileName = task.fileName;
          try {
            const item = await task.load();
            const document = await ingestOne(item, ownerId, (stage) => {
              emit({ type: "stage", fileIndex, fileName, stage, total: tasks.length });
            }, { documentId: task.documentId, pendingObjectKey: task.pendingObjectKey });
            const result: UploadResult = { fileName, ok: true, document };
            results.push(result);
            emit({ type: "file-result", fileIndex, result });
          } catch (error) {
            if (task.pendingObjectKey) await cleanupPendingObject(task.pendingObjectKey).catch(() => undefined);
            const result: UploadResult = { fileName, ok: false, error: uploadError(error) };
            results.push(result);
            emit({ type: "file-result", fileIndex, result });
          }
        }
        const succeeded = results.filter((result) => result.ok).length;
        emit({ type: "complete", data: { results, succeeded, failed: results.length - succeeded } });
        if (!disconnected) controller.close();
      })().catch((error: unknown) => {
        if (!disconnected) controller.error(error);
      });
    },
    cancel() { disconnected = true; },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

async function readBodyWithLimit(request: Request, maxBytes: number): Promise<Uint8Array> {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error("BODY_TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  return body;
}

async function ingestOne(item: File, ownerId: string, onStage: (stage: IngestionStage) => void, storage?: { documentId?: string; pendingObjectKey?: string }) {
  if (item.size > MAX_UPLOAD_BYTES) throw new UploadFailure("FILE_TOO_LARGE", "Files must be 20 MiB or smaller.", 413);
  const type = getFileType(item.name);
  if (!type) throw new UploadFailure("UNSUPPORTED_FILE_TYPE", "Upload a PDF, DOCX, Markdown, or TXT file.", 415);
  const filename = safeDisplayName(item.name);
  const bytes = Buffer.from(await item.arrayBuffer());
  const documentId = storage?.documentId ?? randomUUID();
  let absolutePath: string | undefined;
  let storedObjectKey: string | undefined;
  let storageProvider: "local" | "tigris" = "local";
  let database: Awaited<ReturnType<typeof getDatabase>> | undefined;
  let indexMayExist = false;
  const now = new Date();
  try {
    onStage("extracting");
    const sourcePages = await verifyAndExtract(bytes, type.extension);
    onStage("cleaning");
    const cleaned = cleanExtractedPages(sourcePages);
    const extractedPages = cleaned.pages.filter((page) => page.text.length > 0);
    onStage("chunking");
    const chunked = chunkPages(extractedPages);
    const parents = chunked.parents;
    const chunks = chunked.children;
    if (storage?.pendingObjectKey) {
      storedObjectKey = await promoteUploadedObject(ownerId, documentId, storage.pendingObjectKey);
      storageProvider = "tigris";
    } else {
      const stored = await storeOriginal(ownerId, documentId, filename, bytes);
      storedObjectKey = stored.objectKey;
      absolutePath = stored.absolutePath;
    }
    database = await getDatabase();
    onStage("saving");
    const doc = {
      _id: documentId, ownerId, collectionId: "default", originalName: filename,
      mediaType: type.mediaType, extension: type.extension, byteSize: bytes.length,
      checksumSha256: createHash("sha256").update(bytes).digest("hex"), objectKey: storedObjectKey, storageProvider,
      status: "READY", stage: "COMPLETED", indexStatus: "PENDING", extractedCharacterCount: cleaned.metrics.cleanedCharacters,
      processing: { ...cleaned.metrics, sourcePageCount: sourcePages.length, retainedPageCount: extractedPages.length, parentChunkSizeCharacters: 3200, childChunkSizeCharacters: 1200, childOverlapCharacters: 160, chunkerVersion: "structure-aware-parent-child-3200-1200-160-v1" },
      pageCount: type.extension === "pdf" ? sourcePages.length : null, parentChunkCount: parents.length, chunkCount: chunks.length,
      parserVersion: type.extension === "pdf" ? "pdf-parse" : type.extension === "docx" ? "mammoth" : "plain-text-v1",
      chunkerVersion: "structure-aware-parent-child-3200-1200-160-v1", failure: null, createdAt: now, updatedAt: now, indexedAt: null,
    };
    await database.collection<AppDbDocument>("documents").insertOne(doc);
    if (parents.length) await database.collection<AppDbDocument>("document_parent_chunks").insertMany(parents.map((parent) => ({ ...parent, _id: `${documentId}:parent:${parent.index}`, documentId, ownerId, createdAt: now })));
    if (chunks.length) await database.collection<AppDbDocument>("document_chunks").insertMany(chunks.map((chunk) => ({ ...chunk, _id: `${documentId}:${chunk.index}`, parentId: `${documentId}:parent:${chunk.parentIndex}`, documentId, ownerId, createdAt: now })));
    let indexStatus = "PENDING";
    let indexError: string | null = null;
    if (vectorServicesConfigured()) {
      onStage("indexing");
      indexMayExist = true;
      const claim = await database.collection<AppDbDocument>("documents").updateOne({ _id: documentId, ownerId, status: "READY" }, { $set: { indexStatus: "INDEXING", updatedAt: new Date() } });
      if (claim.modifiedCount !== 1) throw new Error("DOCUMENT_STATE_CHANGED");
      try {
        const indexed = await indexDocumentChunks(database, { _id: documentId, ownerId, collectionId: "default" });
        indexStatus = indexed.status;
      } catch (error) {
        indexStatus = "FAILED";
        indexError = error instanceof VectorServiceError ? error.message : "Indexing failed. Retry from the document list.";
      }
      const completed = await database.collection<AppDbDocument>("documents").updateOne({ _id: documentId, ownerId, status: "READY", indexStatus: "INDEXING" }, { $set: { indexStatus, indexedAt: indexStatus === "READY" ? new Date() : null, updatedAt: new Date() } });
      if (completed.modifiedCount !== 1) throw new Error("DOCUMENT_STATE_CHANGED");
    }
    if (storage?.pendingObjectKey) await cleanupPendingObject(storage.pendingObjectKey).catch(() => undefined);
    return { id: documentId, fileName: filename, extension: type.extension, byteSize: bytes.length, status: "READY", indexStatus, indexError, parentChunkCount: parents.length, chunkCount: chunks.length, pageCount: doc.pageCount, createdAt: now.toISOString() };
  } catch (error) {
    if (indexMayExist) await deleteQdrantDocument(documentId, ownerId).catch(() => undefined);
    if (database) {
      await Promise.all([
        database.collection("document_chunks").deleteMany({ documentId, ownerId }),
        database.collection("document_parent_chunks").deleteMany({ documentId, ownerId }),
        database.collection<AppDbDocument>("documents").deleteOne({ _id: documentId, ownerId }),
      ]).catch(() => undefined);
    }
    if (absolutePath) await unlink(absolutePath).catch(() => undefined);
    if (storageProvider === "tigris" && storedObjectKey) await deleteStoredObject(storedObjectKey).catch(() => undefined);
    if (storage?.pendingObjectKey) await cleanupPendingObject(storage.pendingObjectKey).catch(() => undefined);
    throw error;
  }
}

class UploadFailure extends Error {
  constructor(readonly code: string, message: string, readonly status: number) { super(message); }
}

function uploadError(error: unknown) {
  if (error instanceof UploadFailure) return { code: error.code, message: error.message };
  if (error instanceof Error && error.message === "NO_EXTRACTABLE_TEXT") return { code: "NO_EXTRACTABLE_TEXT", message: "No selectable text was found. Scanned PDFs need OCR, which is not enabled yet." };
  if (error instanceof Error && error.message === "INVALID_FILE") return { code: "INVALID_FILE", message: "The file content does not match its extension or is not valid text." };
  if (error instanceof Error && error.message.startsWith("UPLOADED_OBJECT_")) return { code: "UPLOAD_INCOMPLETE", message: "The file did not finish uploading to secure storage. Please select it again and retry." };
  return { code: "INGESTION_FAILED", message: "The file could not be processed. Check the MongoDB connection, then try again." };
}
