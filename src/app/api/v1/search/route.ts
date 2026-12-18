import { connection } from "next/server";
import type { Document as MongoDocument } from "mongodb";
import { getDatabase } from "@/lib/mongodb";
import { getServerSession } from "@/lib/server-session";
import { EMBEDDING_MODEL, QDRANT_COLLECTION, searchQdrant, VectorServiceError, vectorServicesConfigured } from "@/lib/vector-index";

interface SearchableDocument extends MongoDocument { _id: string; originalName: string; extension: string; ownerId: string; status: string; indexStatus: string; embeddingModel?: string; vectorCollection?: string }
interface ParentPassage extends MongoDocument { _id: string; documentId: string; ownerId: string; text: string }

export async function POST(request: Request) {
  await connection();
  let session;
  try { session = await getServerSession(); }
  catch { return Response.json({ error: { code: "AUTH_UNAVAILABLE", message: "Authentication is unavailable." } }, { status: 503 }); }
  if (!session) return Response.json({ error: { code: "UNAUTHORIZED", message: "Sign in to search your documents." } }, { status: 401 });

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 16 * 1024) return Response.json({ error: { code: "REQUEST_TOO_LARGE", message: "Search requests must be 16 KiB or smaller." } }, { status: 413 });
  let input: unknown;
  try { input = JSON.parse(await readBodyWithLimit(request, 16 * 1024)); }
  catch (error) {
    if (error instanceof Error && error.message === "BODY_TOO_LARGE") return Response.json({ error: { code: "REQUEST_TOO_LARGE", message: "Search requests must be 16 KiB or smaller." } }, { status: 413 });
    return Response.json({ error: { code: "INVALID_JSON", message: "Send a valid JSON request." } }, { status: 400 });
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) return Response.json({ error: { code: "INVALID_REQUEST", message: "Send a question and optional document IDs." } }, { status: 400 });
  const body = input as { question?: unknown; documentIds?: unknown };
  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (!question || question.length > 2000) return Response.json({ error: { code: "INVALID_QUESTION", message: "Enter a question of 1 to 2,000 characters." } }, { status: 400 });

  let requestedIds: string[] | undefined;
  if (body.documentIds !== undefined) {
    if (!Array.isArray(body.documentIds) || body.documentIds.length < 1 || body.documentIds.length > 50 || body.documentIds.some((id) => typeof id !== "string" || id.length < 1 || id.length > 100)) {
      return Response.json({ error: { code: "INVALID_DOCUMENT_SCOPE", message: "Choose between 1 and 50 valid document IDs." } }, { status: 400 });
    }
    requestedIds = [...new Set(body.documentIds as string[])];
  }

  if (!vectorServicesConfigured()) return Response.json({ error: { code: "VECTOR_SERVICES_NOT_CONFIGURED", message: "Dense search needs Cloudflare Workers AI credentials and a running Qdrant service. Configure .env.local and restart the app." } }, { status: 503 });

  try {
    const db = await getDatabase();
    const filter = { ownerId: session.user.id, status: "READY", indexStatus: "READY", embeddingModel: EMBEDDING_MODEL, vectorCollection: QDRANT_COLLECTION, ...(requestedIds ? { _id: { $in: requestedIds } } : {}) };
    const documents = await db.collection<SearchableDocument>("documents").find(filter, { projection: { originalName: 1, extension: 1 } }).toArray();
    if (requestedIds && documents.length !== requestedIds.length) return Response.json({ error: { code: "DOCUMENTS_NOT_SEARCHABLE", message: "One or more selected documents are unavailable or not indexed." } }, { status: 404 });
    if (!documents.length) return Response.json({ error: { code: "NO_INDEXED_DOCUMENTS", message: "Index a document before searching your evidence." } }, { status: 409 });

    const docsById = new Map(documents.map((document) => [document._id, document]));
    const hits = await searchQdrant(db, { ownerId: session.user.id, question, documentIds: documents.map((document) => document._id), limit: 8 });
    const parentIds = [...new Set(hits.map((hit) => hit.parentId).filter((id): id is string => Boolean(id)))];
    const parents = parentIds.length ? await db.collection<ParentPassage>("document_parent_chunks").find({
      _id: { $in: parentIds }, ownerId: session.user.id, documentId: { $in: documents.map((document) => document._id) },
    }, { projection: { text: 1, documentId: 1 } }).toArray() : [];
    const parentsById = new Map(parents.map((parent) => [parent._id, parent]));
    const results = hits.filter((hit) => docsById.has(hit.documentId) && hit.text.length > 0).map((hit, index) => {
      const document = docsById.get(hit.documentId)!;
      const parent = hit.parentId ? parentsById.get(hit.parentId) : undefined;
      return {
        rank: index + 1,
        document: { id: document._id, fileName: document.originalName, extension: document.extension },
        passage: { chunkId: hit.chunkId, chunkIndex: hit.chunkIndex, pageStart: hit.pageStart, pageEnd: hit.pageEnd, headingPath: hit.headingPath, text: hit.text },
        context: parent ? { text: parent.text } : null,
      };
    });
    return Response.json({ data: { mode: "dense_vector", results } });
  } catch (error) {
    const message = error instanceof VectorServiceError ? error.message : "Evidence search could not reach MongoDB or a configured vector service. Check the server logs and service connections.";
    return Response.json({ error: { code: "SEARCH_UNAVAILABLE", message } }, { status: 503 });
  }
}

async function readBodyWithLimit(request: Request, maxBytes: number): Promise<string> {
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
