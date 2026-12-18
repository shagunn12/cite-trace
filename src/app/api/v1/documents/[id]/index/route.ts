import { connection } from "next/server";
import type { Document as MongoDocument } from "mongodb";
import { getDatabase } from "@/lib/mongodb";
import { getServerSession } from "@/lib/server-session";
import { deleteQdrantDocument, indexDocumentChunks, vectorServicesConfigured, VectorServiceError } from "@/lib/vector-index";

interface StoredDocument extends MongoDocument { _id: string; ownerId: string; status: string; indexStatus?: string; collectionId?: string }

export const maxDuration = 300;

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  await connection();
  let session;
  try { session = await getServerSession(); }
  catch { return Response.json({ error: { code: "AUTH_UNAVAILABLE", message: "Authentication is unavailable." } }, { status: 503 }); }
  if (!session) return Response.json({ error: { code: "UNAUTHORIZED", message: "Sign in to index documents." } }, { status: 401 });
  if (!vectorServicesConfigured()) return Response.json({ error: { code: "VECTOR_SERVICES_NOT_CONFIGURED", message: "Add CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, and QDRANT_URL to .env.local. Make sure Qdrant is running, then restart the app." } }, { status: 503 });

  const { id } = await context.params;
  try {
    const db = await getDatabase();
    const documents = db.collection<StoredDocument>("documents");
    const document = await documents.findOne({ _id: id, ownerId: session.user.id });
    if (!document || document.status !== "READY") return Response.json({ error: { code: "NOT_FOUND", message: "Document not found." } }, { status: 404 });
    const claim = await documents.updateOne(
      { _id: id, ownerId: session.user.id, status: "READY", indexStatus: { $ne: "INDEXING" } },
      { $set: { indexStatus: "INDEXING", updatedAt: new Date() } },
    );
    if (claim.modifiedCount !== 1) return Response.json({ error: { code: "INDEX_IN_PROGRESS", message: "This document is already being indexed." } }, { status: 409 });

    try {
      const indexed = await indexDocumentChunks(db, { _id: id, ownerId: session.user.id, collectionId: document.collectionId ?? "default" });
      const completed = await documents.updateOne({ _id: id, ownerId: session.user.id, status: "READY", indexStatus: "INDEXING" }, { $set: { indexStatus: indexed.status, indexedAt: new Date(), updatedAt: new Date() } });
      if (completed.modifiedCount !== 1) {
        await deleteQdrantDocument(id, session.user.id).catch(() => undefined);
        return Response.json({ error: { code: "DOCUMENT_STATE_CHANGED", message: "The document changed while indexing. Refresh the library and retry if needed." } }, { status: 409 });
      }
      return Response.json({ data: { id, indexStatus: indexed.status, indexedCount: indexed.indexedCount } });
    } catch (error) {
      await documents.updateOne({ _id: id, ownerId: session.user.id, status: "READY", indexStatus: "INDEXING" }, { $set: { indexStatus: "FAILED", indexedAt: null, updatedAt: new Date() } }).catch(() => undefined);
      const message = error instanceof VectorServiceError ? error.message : "The document could not be indexed. Check Cloudflare Workers AI and Qdrant, then retry.";
      return Response.json({ error: { code: "INDEXING_FAILED", message } }, { status: 503 });
    }
  } catch {
    return Response.json({ error: { code: "SERVICE_UNAVAILABLE", message: "Document indexing is temporarily unavailable." } }, { status: 503 });
  }
}
