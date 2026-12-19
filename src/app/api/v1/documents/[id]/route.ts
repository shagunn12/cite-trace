import { rm } from "node:fs/promises";
import path from "node:path";
import { connection } from "next/server";
import { getServerSession } from "@/lib/server-session";
import { getDatabase } from "@/lib/mongodb";
import { deleteQdrantDocument, VectorServiceError, vectorServicesConfigured } from "@/lib/vector-index";
import { deleteStoredObject } from "@/lib/object-storage";
import type { Document as MongoDocument } from "mongodb";

interface StoredDocument extends MongoDocument { _id: string; ownerId: string; objectKey?: string; storageProvider?: "local" | "tigris"; status?: string }

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  await connection();
  let session;
  try { session = await getServerSession(); }
  catch { return Response.json({ error: { code: "AUTH_UNAVAILABLE", message: "Authentication is unavailable." } }, { status: 503 }); }
  if (!session) return Response.json({ error: { code: "UNAUTHORIZED", message: "Sign in to delete documents." } }, { status: 401 });

  const { id } = await context.params;
  try {
    const db = await getDatabase();
    const documents = db.collection<StoredDocument>("documents");
    const document = await documents.findOne({ _id: id, ownerId: session.user.id });
    if (!document) return Response.json({ error: { code: "NOT_FOUND", message: "Document not found." } }, { status: 404 });

    await documents.updateOne({ _id: id, ownerId: session.user.id }, { $set: { status: "DELETING", updatedAt: new Date() } });
    if (document.indexStatus === "READY") await deleteQdrantDocument(id, session.user.id);
    else if (["INDEXING", "FAILED"].includes(String(document.indexStatus)) && vectorServicesConfigured()) {
      await deleteQdrantDocument(id, session.user.id).catch(() => undefined);
    }
    await db.collection("document_chunks").deleteMany({ documentId: id, ownerId: session.user.id });
    await db.collection("document_parent_chunks").deleteMany({ documentId: id, ownerId: session.user.id });
    if (document.objectKey) {
      if (document.storageProvider === "tigris") {
        await deleteStoredObject(document.objectKey);
      } else {
        const storageRoot = path.resolve(process.cwd(), ".local-storage");
        const objectPath = path.resolve(storageRoot, document.objectKey);
        if (!objectPath.startsWith(`${storageRoot}${path.sep}`)) {
          return Response.json({ error: { code: "INVALID_STORAGE_KEY", message: "Stored file path is invalid; document cleanup can be retried." } }, { status: 500 });
        }
        await rm(objectPath, { force: true });
      }
    }
    await documents.deleteOne({ _id: id, ownerId: session.user.id });
    return Response.json({ data: { id, status: "DELETED" } });
  } catch (error) {
    const message = error instanceof VectorServiceError ? error.message : "Deletion could not finish. Retry it from the document list; cleanup is safe to retry.";
    return Response.json({ error: { code: "DELETE_INCOMPLETE", message } }, { status: 503 });
  }
}
