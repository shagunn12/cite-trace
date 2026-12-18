import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { CiteShell } from "@/components/cite-shell";
import { DocumentLibrary } from "@/components/document-library";
import { LibraryLoadingSkeleton } from "@/components/loading-skeletons";
import { getServerSession } from "@/lib/server-session";
import { getDatabase } from "@/lib/mongodb";
import { currentIndexStatus } from "@/lib/vector-index";

type DocumentRow = { _id: string; originalName: string; extension: string; byteSize: number; status: string; indexStatus?: string; embeddingModel?: string; vectorCollection?: string; chunkCount: number; pageCount: number | null; createdAt: Date };

export default function LibraryPage() {
  return <CiteShell><div className="content-wrap">
    <Suspense fallback={<LibraryLoadingSkeleton />}>
      <LibraryContent />
    </Suspense>
  </div></CiteShell>;
}

async function LibraryContent() {
  await connection();
  const session = await getServerSession();
  if (!session) redirect("/sign-in");
  let documents: DocumentRow[] = [];
  let storageAvailable = true;
  try {
    const db = await getDatabase();
    documents = await db.collection<DocumentRow>("documents").find({ ownerId: session.user.id, status: { $ne: "DELETED" } }).sort({ createdAt: -1 }).toArray();
  } catch { storageAvailable = false; }
  return <>
    <header className="page-heading"><div><div className="eyebrow">Your research archive</div><div className="heading-row"><h1>Document library</h1><span className="count-badge">{documents.length} documents</span></div><p>Your uploads, grouped by month so you can pick up where you left off.</p></div></header>
    {!storageAvailable && <p className="notice warning" role="status">Document storage is unavailable. Check the MongoDB connection and try again.</p>}
    <DocumentLibrary documents={documents.map((doc) => ({ id: doc._id, originalName: doc.originalName, extension: doc.extension, byteSize: doc.byteSize, status: doc.status, indexStatus: currentIndexStatus(doc), chunkCount: doc.chunkCount, pageCount: doc.pageCount, createdAt: doc.createdAt.toISOString() }))} />
  </>;
}
