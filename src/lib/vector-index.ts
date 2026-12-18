import { createHash } from "node:crypto";
import type { Db, Document as MongoDocument } from "mongodb";

export const EMBEDDING_PROVIDER = "Cloudflare Workers AI";
export const EMBEDDING_MODEL = (process.env.CLOUDFLARE_EMBEDDING_MODEL ?? "@cf/baai/bge-m3").trim();
export const EMBEDDING_DIMENSIONS = 1024;
export const QDRANT_COLLECTION = (process.env.QDRANT_COLLECTION ?? "citetrace_chunks_bge_m3_v1").trim();
export const SPARSE_ENCODER = "qdrant/bm25";
export const SPARSE_VECTOR_NAME = "bm25";
export const RRF_RANK_CONSTANT = 60;
export const RETRIEVAL_CANDIDATE_LIMIT = 40;
const LEGACY_QDRANT_COLLECTION = "citetrace_chunks_v1";

export type RetrievalMode = "dense" | "sparse" | "hybrid";

export type VectorSearchHit = {
  text: string;
  documentId: string;
  chunkId: string;
  parentId: string | null;
  chunkIndex: number | null;
  pageStart: number | null;
  pageEnd: number | null;
  headingPath: string[];
};

export class VectorConfigError extends Error {}
export class VectorServiceError extends Error {}

export function currentIndexStatus(document: { indexStatus?: string; embeddingModel?: string; vectorCollection?: string; sparseEncoder?: string }) {
  if (document.indexStatus === "READY" && (document.embeddingModel !== EMBEDDING_MODEL || document.vectorCollection !== QDRANT_COLLECTION || document.sparseEncoder !== SPARSE_ENCODER)) return "STALE";
  return document.indexStatus;
}

export function vectorServicesConfigured() {
  return embeddingServiceConfigured() && qdrantServiceConfigured();
}

export function embeddingServiceConfigured() {
  return Boolean(process.env.CLOUDFLARE_ACCOUNT_ID?.trim() && process.env.CLOUDFLARE_API_TOKEN?.trim());
}

export function qdrantServiceConfigured() {
  return Boolean(process.env.QDRANT_URL?.trim());
}

function validateEmbeddingConfig() {
  if (!Number.isSafeInteger(EMBEDDING_DIMENSIONS) || EMBEDDING_DIMENSIONS < 1) {
    throw new VectorConfigError("The configured embedding dimensions are invalid.");
  }
  if (!EMBEDDING_MODEL.trim()) throw new VectorConfigError("CLOUDFLARE_EMBEDDING_MODEL cannot be empty.");
  if (!QDRANT_COLLECTION || QDRANT_COLLECTION.length > 255) throw new VectorConfigError("QDRANT_COLLECTION must be 1 to 255 characters.");
}

async function embedTexts(texts: string[]): Promise<number[][]> {
  validateEmbeddingConfig();
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!accountId || !apiToken) throw new VectorConfigError("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are required for embeddings.");
  const output: number[][] = [];
  for (let offset = 0; offset < texts.length; offset += 64) {
    let response: Response;
    try {
      response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/v1/embeddings`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: EMBEDDING_MODEL, input: texts.slice(offset, offset + 64) }),
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      throw new VectorServiceError("Cloudflare Workers AI could not be reached.");
    }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new VectorServiceError("Cloudflare rejected the Workers AI credentials or account access. Check CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN.");
      if (response.status === 429) throw new VectorServiceError("Cloudflare Workers AI rate limit reached. Wait, then retry indexing.");
      throw new VectorServiceError(`Cloudflare Workers AI embeddings returned HTTP ${response.status}.`);
    }
    const payload = await response.json() as { data?: Array<{ index: number; embedding: number[] }> };
    if (!Array.isArray(payload.data) || payload.data.length !== Math.min(64, texts.length - offset)) throw new VectorServiceError("Cloudflare Workers AI returned an incomplete embedding batch.");
    const ordered = [...payload.data].sort((a, b) => a.index - b.index);
    for (const [index, item] of ordered.entries()) {
      if (item.index !== index || !Array.isArray(item.embedding) || item.embedding.length !== EMBEDDING_DIMENSIONS || item.embedding.some((value) => !Number.isFinite(value))) {
        throw new VectorServiceError("Cloudflare Workers AI returned invalid vector data. Check that the configured model produces 1,024-dimensional embeddings.");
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
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new VectorServiceError("Qdrant rejected its API key. Check QDRANT_API_KEY and retry indexing.");
    throw new VectorServiceError(`Qdrant returned HTTP ${response.status}.`);
  }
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
    const collection = await response.json() as { result?: { config?: { params?: { vectors?: { size?: number } | Record<string, { size?: number }>; sparse_vectors?: Record<string, { modifier?: string }> } } } };
    const params = collection.result?.config?.params;
    const vectors = params?.vectors;
    const dimension = vectors && "size" in vectors ? vectors.size : undefined;
    if (dimension !== EMBEDDING_DIMENSIONS) throw new VectorServiceError("The configured Qdrant collection does not match the embedding dimensions.");
    if (params?.sparse_vectors?.[SPARSE_VECTOR_NAME]?.modifier !== "idf") {
      await qdrantRequest(`/collections/${name}/vectors/${encodeURIComponent(SPARSE_VECTOR_NAME)}`, {
        method: "PUT",
        body: JSON.stringify({ sparse: { modifier: "idf" } }),
      });
    }
  } else {
    if (response.status !== 404) throw new VectorServiceError(`Qdrant returned HTTP ${response.status}.`);
    await qdrantRequest(`/collections/${name}`, {
      method: "PUT",
      body: JSON.stringify({
        vectors: { size: EMBEDDING_DIMENSIONS, distance: "Cosine" },
        sparse_vectors: { [SPARSE_VECTOR_NAME]: { modifier: "idf" } },
      }),
    });
  }
  for (const fieldName of ["ownerId", "documentId"]) {
    await qdrantRequest(`/collections/${name}/index?wait=true`, {
      method: "PUT",
      body: JSON.stringify({ field_name: fieldName, field_schema: "keyword" }),
    });
  }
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
  const points = chunks.map((chunk, i) => {
    const headings = Array.isArray(chunk.headingPath) ? chunk.headingPath.map(String).join(" > ") : "";
    const text = String(chunk.text);
    return {
      id: pointId(document._id, String(chunk._id)),
      vector: {
        "": vectors[i],
        [SPARSE_VECTOR_NAME]: { text: [headings, text].filter(Boolean).join("\n\n"), model: SPARSE_ENCODER },
      },
      payload: {
        ownerId: document.ownerId, collectionId: document.collectionId,
        documentId: document._id, chunkId: String(chunk._id), chunkIndex: chunk.index,
        parentId: typeof chunk.parentId === "string" ? chunk.parentId : null,
        pageStart: chunk.pageStart ?? null, pageEnd: chunk.pageEnd ?? null,
        headingPath: chunk.headingPath ?? [], text,
      },
    };
  });
  try {
    for (let offset = 0; offset < points.length; offset += 128) {
      await qdrantRequest(`/collections/${encodeURIComponent(QDRANT_COLLECTION)}/points?wait=true`, { method: "PUT", body: JSON.stringify({ points: points.slice(offset, offset + 128) }) });
    }
    await db.collection("document_chunks").updateMany({ documentId: document._id, ownerId: document.ownerId }, { $set: { embeddingModel: EMBEDDING_MODEL, vectorCollection: QDRANT_COLLECTION, sparseEncoder: SPARSE_ENCODER } });
    await db.collection<MongoDocument & { _id: string; ownerId: string }>("documents").updateOne({ _id: document._id, ownerId: document.ownerId }, { $set: { embeddingModel: EMBEDDING_MODEL, vectorCollection: QDRANT_COLLECTION, sparseEncoder: SPARSE_ENCODER } });
  } catch (error) {
    await deleteQdrantPointsFromCollection(QDRANT_COLLECTION, document._id, document.ownerId).catch(() => undefined);
    throw error;
  }
  return { status: "READY" as const, indexedCount: points.length };
}

export async function searchQdrant(input: { ownerId: string; question: string; documentIds?: string[]; limit?: number; retrievalMode?: RetrievalMode }) {
  const mode = input.retrievalMode ?? "hybrid";
  const limit = Math.max(1, Math.min(input.limit ?? 8, 50));
  const candidateLimit = Math.max(limit, RETRIEVAL_CANDIDATE_LIMIT);
  await ensureQdrantCollection();
  const must: Array<Record<string, unknown>> = [{ key: "ownerId", match: { value: input.ownerId } }];
  if (input.documentIds?.length) must.push({ key: "documentId", match: { any: input.documentIds } });
  const filter = { must };
  const densePromise = mode === "sparse" ? Promise.resolve([]) : embedTexts([input.question]).then(([vector]) =>
    queryQdrant({ query: vector, limit: candidateLimit, with_payload: true, filter }));
  const sparsePromise = mode === "dense" ? Promise.resolve([]) : queryQdrant({
    query: { text: input.question, model: SPARSE_ENCODER },
    using: SPARSE_VECTOR_NAME,
    limit: candidateLimit,
    with_payload: true,
    filter,
    params: { idf: { corpus: { must: [{ key: "ownerId", match: { value: input.ownerId } }] } } },
  });
  const [denseHits, sparseHits] = await Promise.all([densePromise, sparsePromise]);
  if (mode === "dense") return denseHits.slice(0, limit);
  if (mode === "sparse") return sparseHits.slice(0, limit);
  return reciprocalRankFusion(denseHits, sparseHits, limit);
}

export async function compareQdrantModes(input: { ownerId: string; questions: string[]; documentIds: string[]; limit?: number }) {
  const limit = Math.max(1, Math.min(input.limit ?? 8, 50));
  const candidateLimit = Math.max(limit, RETRIEVAL_CANDIDATE_LIMIT);
  const embeddings = await embedTexts(input.questions);
  await ensureQdrantCollection();
  const comparisons: Array<{ dense: VectorSearchHit[]; sparse: VectorSearchHit[]; hybrid: VectorSearchHit[] }> = [];

  for (let offset = 0; offset < input.questions.length; offset += 4) {
    const batch = input.questions.slice(offset, offset + 4);
    const batchResults = await Promise.all(batch.map(async (question, batchIndex) => {
      const ownerFilter = { key: "ownerId", match: { value: input.ownerId } };
      const filter = { must: [ownerFilter, { key: "documentId", match: { any: input.documentIds } }] };
      const [dense, sparse] = await Promise.all([
        queryQdrant({ query: embeddings[offset + batchIndex], limit: candidateLimit, with_payload: true, filter }),
        queryQdrant({
          query: { text: question, model: SPARSE_ENCODER },
          using: SPARSE_VECTOR_NAME,
          limit: candidateLimit,
          with_payload: true,
          filter,
          params: { idf: { corpus: { must: [ownerFilter, { key: "documentId", match: { any: input.documentIds } }] } } },
        }),
      ]);
      return { dense: dense.slice(0, limit), sparse: sparse.slice(0, limit), hybrid: reciprocalRankFusion(dense, sparse, limit) };
    }));
    comparisons.push(...batchResults);
  }
  return comparisons;
}

async function queryQdrant(body: Record<string, unknown>): Promise<VectorSearchHit[]> {
  const result = await qdrantRequest<{ result?: { points?: Array<{ score: number; payload?: Record<string, unknown> }> } | Array<{ score: number; payload?: Record<string, unknown> }> }>(`/collections/${encodeURIComponent(QDRANT_COLLECTION)}/points/query`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  const points = Array.isArray(result.result) ? result.result : result.result?.points;
  if (!Array.isArray(points)) throw new VectorServiceError("Qdrant returned an unexpected search response.");
  return points.map((point) => ({
    text: typeof point.payload?.text === "string" ? point.payload.text : "",
    documentId: String(point.payload?.documentId ?? ""),
    chunkId: String(point.payload?.chunkId ?? ""),
    parentId: typeof point.payload?.parentId === "string" ? point.payload.parentId : null,
    chunkIndex: typeof point.payload?.chunkIndex === "number" ? point.payload.chunkIndex : null,
    pageStart: typeof point.payload?.pageStart === "number" ? point.payload.pageStart : null,
    pageEnd: typeof point.payload?.pageEnd === "number" ? point.payload.pageEnd : null,
    headingPath: Array.isArray(point.payload?.headingPath) ? point.payload.headingPath.map(String) : [],
  }));
}

export function reciprocalRankFusion(denseHits: VectorSearchHit[], sparseHits: VectorSearchHit[], limit: number) {
  const fused = new Map<string, { hit: VectorSearchHit; score: number; denseRank: number; sparseRank: number }>();
  for (const [hits, branch] of [[denseHits, "denseRank"], [sparseHits, "sparseRank"]] as const) {
    hits.forEach((hit, index) => {
      const key = `${hit.documentId}:${hit.chunkId}`;
      const existing = fused.get(key) ?? { hit, score: 0, denseRank: Number.POSITIVE_INFINITY, sparseRank: Number.POSITIVE_INFINITY };
      existing.score += 1 / (RRF_RANK_CONSTANT + index + 1);
      existing[branch] = index + 1;
      fused.set(key, existing);
    });
  }
  return [...fused.values()]
    .sort((a, b) => b.score - a.score || a.denseRank - b.denseRank || a.sparseRank - b.sparseRank || a.hit.chunkId.localeCompare(b.hit.chunkId))
    .slice(0, limit)
    .map(({ hit }) => hit);
}

export async function deleteQdrantDocument(documentId: string, ownerId: string) {
  const collections = [...new Set([QDRANT_COLLECTION, LEGACY_QDRANT_COLLECTION])];
  for (const collection of collections) {
    await ensureQdrantPayloadIndexesIfPresent(collection);
    await deleteQdrantPointsFromCollection(collection, documentId, ownerId);
  }
}

async function ensureQdrantPayloadIndexesIfPresent(collection: string) {
  const { url, apiKey } = qdrantConfig();
  const headers = apiKey ? { "api-key": apiKey } : undefined;
  let response: Response;
  try {
    response = await fetch(`${url}/collections/${encodeURIComponent(collection)}`, { headers, signal: AbortSignal.timeout(10_000) });
  } catch { throw new VectorServiceError("Qdrant could not be reached."); }
  if (response.status === 404) {
    await response.body?.cancel();
    return;
  }
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 401 || response.status === 403) throw new VectorServiceError("Qdrant rejected its API key. Check QDRANT_API_KEY and retry deletion.");
    throw new VectorServiceError(`Qdrant returned HTTP ${response.status}.`);
  }
  await response.body?.cancel();
  const name = encodeURIComponent(collection);
  for (const fieldName of ["ownerId", "documentId"]) {
    await qdrantRequest(`/collections/${name}/index?wait=true`, {
      method: "PUT",
      body: JSON.stringify({ field_name: fieldName, field_schema: "keyword" }),
    });
  }
}

async function deleteQdrantPointsFromCollection(collection: string, documentId: string, ownerId: string) {
  const filter = { must: [{ key: "documentId", match: { value: documentId } }, { key: "ownerId", match: { value: ownerId } }] };
  const { url, apiKey } = qdrantConfig();
  const headers = new Headers({ "Content-Type": "application/json" });
  if (apiKey) headers.set("api-key", apiKey);
  let response: Response;
  try {
    response = await fetch(`${url}/collections/${encodeURIComponent(collection)}/points/delete?wait=true`, { method: "POST", headers, body: JSON.stringify({ filter }), signal: AbortSignal.timeout(30_000) });
  } catch { throw new VectorServiceError("Qdrant could not be reached."); }
  if (response.status === 404) return;
  if (!response.ok) throw new VectorServiceError(`Qdrant returned HTTP ${response.status}.`);
}
