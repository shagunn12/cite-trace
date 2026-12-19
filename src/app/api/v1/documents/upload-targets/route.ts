import { connection } from "next/server";
import { randomUUID } from "node:crypto";
import { getServerSession } from "@/lib/server-session";
import { MAX_UPLOAD_BYTES, getFileType, safeDisplayName } from "@/lib/ingestion";
import { createObjectUploadTarget, objectStorageMode } from "@/lib/object-storage";

const MAX_FILES = 10;
const MAX_BATCH_BYTES = 100 * 1024 * 1024;
const MAX_REQUEST_BYTES = 32 * 1024;

type UploadMetadata = { name?: unknown; size?: unknown };

export async function POST(request: Request) {
  await connection();
  let session;
  try { session = await getServerSession(); }
  catch { return Response.json({ error: { code: "AUTH_UNAVAILABLE", message: "Authentication is unavailable." } }, { status: 503 }); }
  if (!session) return Response.json({ error: { code: "UNAUTHORIZED", message: "Sign in to upload documents." } }, { status: 401 });

  let body: unknown;
  try { body = JSON.parse(await readBodyWithLimit(request, MAX_REQUEST_BYTES)); }
  catch (error) {
    if (error instanceof Error && error.message === "BODY_TOO_LARGE") return Response.json({ error: { code: "REQUEST_TOO_LARGE", message: "Upload metadata is too large." } }, { status: 413 });
    return Response.json({ error: { code: "INVALID_JSON", message: "Send valid upload metadata." } }, { status: 400 });
  }
  const items = body && typeof body === "object" && !Array.isArray(body) ? (body as { files?: unknown }).files : null;
  if (!Array.isArray(items) || items.length < 1 || items.length > MAX_FILES) {
    return Response.json({ error: { code: "INVALID_UPLOADS", message: `Choose between 1 and ${MAX_FILES} supported files.` } }, { status: 400 });
  }

  const files: Array<{ name: string; size: number; mediaType: string }> = [];
  for (const item of items as UploadMetadata[]) {
    if (typeof item.name !== "string" || item.name.length > 500 || typeof item.size !== "number" || !Number.isSafeInteger(item.size) || item.size < 1 || item.size > MAX_UPLOAD_BYTES) {
      return Response.json({ error: { code: "INVALID_UPLOAD", message: "Each file must be between 1 byte and 20 MiB." } }, { status: 400 });
    }
    const fileType = getFileType(item.name);
    if (!fileType) return Response.json({ error: { code: "UNSUPPORTED_FILE_TYPE", message: "Upload a PDF, DOCX, Markdown, or TXT file." } }, { status: 415 });
    files.push({ name: safeDisplayName(item.name), size: item.size, mediaType: fileType.mediaType });
  }
  if (files.reduce((total, file) => total + file.size, 0) > MAX_BATCH_BYTES) {
    return Response.json({ error: { code: "BATCH_TOO_LARGE", message: "A batch can contain up to 100 MiB total." } }, { status: 413 });
  }

  try {
    if (objectStorageMode() === "local") return Response.json({ data: { mode: "local" } }, { headers: { "Cache-Control": "no-store" } });
    const uploads = await Promise.all(files.map(async (file) => {
      const documentId = randomUUID();
      const target = await createObjectUploadTarget(session.user.id, documentId, file.name, file.mediaType);
      return { documentId, fileName: file.name, size: file.size, objectKey: target.key, uploadUrl: target.uploadUrl, contentType: file.mediaType };
    }));
    return Response.json({ data: { mode: "tigris", uploads } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "HOSTED_STORAGE_NOT_CONFIGURED") {
      return Response.json({ error: { code: "HOSTED_STORAGE_NOT_CONFIGURED", message: "Tigris storage is required for hosted uploads. Configure the Tigris storage variables, then redeploy." } }, { status: 503 });
    }
    return Response.json({ error: { code: "UPLOAD_SETUP_FAILED", message: "Could not prepare secure upload links. Check the Tigris storage configuration and try again." } }, { status: 503 });
  }
}

async function readBodyWithLimit(request: Request, maxBytes: number) {
  if (!request.body) return "";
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
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}
