import { createHash } from "node:crypto";
import type { Db } from "mongodb";

export const EMBEDDING_MODEL = (process.env.OPENAI_EMBEDDING_MODEL ?? "text-embedding-3-small").trim();
export const EMBEDDING_DIMENSIONS = Number(process.env.OPENAI_EMBEDDING_DIMENSIONS ?? "1536");
export const QDRANT_COLLECTION = (process.env.QDRANT_COLLECTION ?? "citetrace_chunks_v1").trim();

export class VectorConfigError extends Error {}
export class VectorServiceError extends Error {}

export function vectorServicesConfigured() {
  return Boolean(process.env.OPENAI_API_KEY?.trim() && process.env.QDRANT_URL?.trim());
}

function validateEmbeddingConfig() {
  if (!Number.isSafeInteger(EMBEDDING_DIMENSIONS) || EMBEDDING_DIMENSIONS < 1) {
    throw new VectorConfigError("OPENAI_EMBEDDING_DIMENSIONS must be a positive integer.");
  }
  if (!EMBEDDING_MODEL.trim()) throw new VectorConfigError("OPENAI_EMBEDDING_MODEL cannot be empty.");
  if (!QDRANT_COLLECTION || QDRANT_COLLECTION.length > 255) throw new VectorConfigError("QDRANT_COLLECTION must be 1 to 255 characters.");
}

async function embedTexts(texts: string[]): Promise<number[][]> {
  validateEmbeddingConfig();
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey?.trim()) throw new VectorConfigError("OPENAI_API_KEY is not configured.");
  const output: number[][] = [];
  for (let offset = 0; offset < texts.length; offset += 64) {
    const response = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey.trim()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: EMBEDDING_MODEL, input: texts.slice(offset, offset + 64), dimensions: EMBEDDING_DIMENSIONS, encoding_format: "float" }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new VectorServiceError(`Embedding provider returned HTTP ${response.status}.`);
    const payload = await response.json() as { data?: Array<{ index: number; embedding: number[] }> };
    if (!Array.isArray(payload.data) || payload.data.length !== Math.min(64, texts.length - offset)) throw new VectorServiceError("Embedding provider returned an incomplete batch.");
    const ordered = [...payload.data].sort((a, b) => a.index - b.index);
    for (const [index, item] of ordered.entries()) {
      if (item.index !== index || !Array.isArray(item.embedding) || item.embedding.length !== EMBEDDING_DIMENSIONS || item.embedding.some((value) => !Number.isFinite(value))) {
        throw new VectorServiceError("Embedding provider returned invalid vector data.");
      }
      output.push(item.embedding);
    }
  }
  return output;
}

function qdrantConfig() {
  const url = process.env.QDRANT_URL?.trim().replace(/\/$/, "");
  if (!url) throw new VectorConfigError("QDRANT_URL is not configured.");
  let parsed: URL;
  try { parsed = new URL(url); }
  catch { throw new VectorConfigError("QDRANT_URL is invalid."); }
  const localHttp = parsed.protocol === "http:" && ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname);
  if (parsed.protocol !== "https:" && !localHttp) throw new VectorConfigError("QDRANT_URL must use HTTPS except for a local development service.");
  if (parsed.username || parsed.password) throw new VectorConfigError("Do not put credentials in QDRANT_URL; use QDRANT_API_KEY.");
  return { url, apiKey: process.env.QDRANT_API_KEY?.trim() };
}

async function qdrantRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { url, apiKey } = qdrantConfig();
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  if (apiKey) headers.set("api-key", apiKey);
  let response: Response;
  try { response = await fetch(`${url}${path}`, { ...init, headers, signal: init.signal ?? AbortSignal.timeout(30_000) }); }
  catch { throw new VectorServiceError("Qdrant could not be reached."); }
  if (!response.ok) throw new VectorServiceError(`Qdrant returned HTTP ${response.status}.`);
  return response.json() as Promise<T>;
}

export async function ensureQdrantCollection() {
  validateEmbeddingConfig();
  const name = encodeURIComponent(QDRANT_COLLECTION);
  const { url, apiKey } = qdrantConfig();
  const headers = apiKey ? { "api-key": apiKey } : undefined;
  let response: Response;
  try { response = await fetch(`${url}/collections/${name}`, { headers, signal: AbortSignal.timeout(10_000) }); }
  catch { throw new VectorServiceError("Qdrant could not be reached."); }
  if (response.ok) {
    const collection = await response.json() as { result?: { config?: { params?: { vectors?: { size?: number } | Record<string, { size?: number }> } } } };
    const vectors = collection.result?.config?.params?.vectors;
    const dimension = vectors && "size" in vectors ? vectors.size : undefined;
    if (dimension !== EMBEDDING_DIMENSIONS) throw new VectorServiceError("The configured Qdrant collection does not match the embedding dimensions.");
    return;
  }
  if (response.status !== 404) throw new VectorServiceError(`Qdrant returned HTTP ${response.status}.`);
  await qdrantRequest(`/collections/${name}`, { method: "PUT", body: JSON.stringify({ vectors: { size: EMBEDDING_DIMENSIONS, distance: "Cosine" } }) });
}

function pointId(documentId: string, chunkId: string) {
  const namespace = Buffer.from("e32358ba-1e30-4d9d-8b26-d5b6f82754ab".replaceAll("-", ""), "hex");
  const hex = createHash("sha1").update(Buffer.concat([namespace, Buffer.from(`${documentId}:${chunkId}`)])).digest("hex").slice(0, 32).split("");
  hex[12] = "5";
  hex[16] = ((Number.parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const value = hex.join("");
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
}

export async function indexDocumentChunks(db: Db, document: { _id: string; ownerId: string; collectionId: string }) {
  if (!vectorServicesConfigured()) return { status: "PENDING" as const, indexedCount: 0 };
  const chunks = await db.collection("document_chunks").find({ documentId: document._id, ownerId: document.ownerId }).sort({ index: 1 }).toArray();
  if (!chunks.length) throw new VectorServiceError("Document contains no chunks to index.");
  const vectors = await embedTexts(chunks.map((chunk) => {
    const headings = Array.isArray(chunk.headingPath) ? chunk.headingPath.map(String).join(" > ") : "";
    return [headings, String(chunk.text)].filter(Boolean).join("\n\n");
  }));
  await ensureQdrantCollection();
  const points = chunks.map((chunk, i) => ({
    id: pointId(document._id, String(chunk._id)),
    vector: vectors[i],
    payload: {
      ownerId: document.ownerId, collectionId: document.collectionId,
      documentId: document._id, chunkId: String(chunk._id), chunkIndex: chunk.index,
      parentId: typeof chunk.parentId === "string" ? chunk.parentId : null,
      pageStart: chunk.pageStart ?? null, pageEnd: chunk.pageEnd ?? null,
      headingPath: chunk.headingPath ?? [], text: chunk.text,
    },
  }));
  try {
    for (let offset = 0; offset < points.length; offset += 128) {
      await qdrantRequest(`/collections/${encodeURIComponent(QDRANT_COLLECTION)}/points?wait=true`, { method: "PUT", body: JSON.stringify({ points: points.slice(offset, offset + 128) }) });
    }
    await db.collection("document_chunks").updateMany({ documentId: document._id, ownerId: document.ownerId }, { $set: { embeddingModel: EMBEDDING_MODEL, vectorCollection: QDRANT_COLLECTION } });
  } catch (error) {
    await deleteQdrantDocument(document._id, document.ownerId).catch(() => undefined);
    throw error;
  }
  return { status: "READY" as const, indexedCount: points.length };
}

export async function searchQdrant(db: Db, input: { ownerId: string; question: string; documentIds?: string[]; limit?: number }) {
  const [vector] = await embedTexts([input.question]);
  const must: Array<Record<string, unknown>> = [{ key: "ownerId", match: { value: input.ownerId } }];
  if (input.documentIds?.length) must.push({ key: "documentId", match: { any: input.documentIds } });
  const result = await qdrantRequest<{ result?: Array<{ id: string | number; score: number; payload?: Record<string, unknown> }> }>(`/collections/${encodeURIComponent(QDRANT_COLLECTION)}/points/query`, {
    method: "POST",
    body: JSON.stringify({ query: vector, limit: input.limit ?? 8, with_payload: true, filter: { must } }),
  });
  return (result.result ?? []).map((point) => ({
    score: point.score,
    text: typeof point.payload?.text === "string" ? point.payload.text : "",
    documentId: String(point.payload?.documentId ?? ""),
    chunkId: String(point.payload?.chunkId ?? ""),
    parentId: typeof point.payload?.parentId === "string" ? point.payload.parentId : null,
    chunkIndex: typeof point.payload?.chunkIndex === "number" ? point.payload.chunkIndex : null,
    pageStart: point.payload?.pageStart ?? null,
    pageEnd: point.payload?.pageEnd ?? null,
    headingPath: Array.isArray(point.payload?.headingPath) ? point.payload.headingPath : [],
  }));
}

export async function deleteQdrantDocument(documentId: string, ownerId: string) {
  const filter = { must: [{ key: "documentId", match: { value: documentId } }, { key: "ownerId", match: { value: ownerId } }] };
  const { url, apiKey } = qdrantConfig();
  const headers = new Headers({ "Content-Type": "application/json" });
  if (apiKey) headers.set("api-key", apiKey);
  let response: Response;
  try {
    response = await fetch(`${url}/collections/${encodeURIComponent(QDRANT_COLLECTION)}/points/delete?wait=true`, { method: "POST", headers, body: JSON.stringify({ filter }), signal: AbortSignal.timeout(30_000) });
  } catch { throw new VectorServiceError("Qdrant could not be reached."); }
  if (response.status === 404) return;
  if (!response.ok) throw new VectorServiceError(`Qdrant returned HTTP ${response.status}.`);
}
