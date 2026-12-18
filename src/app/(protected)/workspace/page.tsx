import { Suspense } from "react";
import Link from "next/link";
import { CiteShell } from "@/components/cite-shell";
import { DocumentUploader } from "@/components/document-uploader";
import { getServerSession } from "@/lib/server-session";
import { getDatabase } from "@/lib/mongodb";
import { DocumentActions } from "@/components/document-actions";
import { IndexDocumentButton } from "@/components/index-document-button";
import { EvidenceSearch } from "@/components/evidence-search";
import { connection } from "next/server";
import { WorkspaceContentLoadingSkeleton } from "@/components/loading-skeletons";
import { currentIndexStatus } from "@/lib/vector-index";

type DocumentRow = { _id: string; originalName: string; extension: string; byteSize: number; status: string; indexStatus?: string; embeddingModel?: string; vectorCollection?: string; sparseEncoder?: string; chunkCount: number; pageCount: number | null; createdAt: Date };

export default function WorkspacePage() {
  return <CiteShell><div className="content-wrap">
    <Suspense fallback={<WorkspaceContentLoadingSkeleton />}>
      <WorkspaceContent />
    </Suspense>
  </div></CiteShell>;
}

async function WorkspaceContent() {
  await connection();
  const session = await getServerSession();
  let documents: DocumentRow[] = [];
  let storageAvailable = true;
  try {
    const db = await getDatabase();
    documents = await db.collection<DocumentRow>("documents").find({ ownerId: session?.user.id, status: { $ne: "DELETED" } }).sort({ createdAt: -1 }).limit(100).toArray();
  } catch { storageAvailable = false; }
  const ready = documents.filter((doc) => doc.status === "READY").length;
  const indexed = documents.filter((doc) => doc.status === "READY" && currentIndexStatus(doc) === "READY").length;
  const benchmarkDocument = documents.find((doc) => doc.originalName === "IoT_Exam_Notes_SHORT.pdf" && doc.status === "READY" && currentIndexStatus(doc) === "READY");
  return <>
    <header className="page-heading"><div><div className="heading-row"><h1>Research</h1><span className="count-badge">{indexed} searchable</span></div><p>Ask a question across your indexed files.</p></div></header>
    <section className="panel upload-panel"><div><span className="eyebrow">Upload</span><h2>Add documents</h2><p>Scanned PDFs need OCR, which isn’t available yet.</p></div><DocumentUploader /></section>
    {!storageAvailable && <p className="notice warning" role="status">Document storage is unavailable. Check the MongoDB connection and try again.</p>}
    <section className="library"><div className="library-heading"><div><div className="heading-row"><h2>Recent uploads</h2><span className="count-badge">{ready} ready</span></div><p className="library-description"><Link href="/library">View all documents →</Link></p></div></div>
      {documents.length ? <div className="document-list">{documents.map((doc) => <article className="document-row" key={doc._id}>
        <Link className="document-open" href={`/document?id=${encodeURIComponent(doc._id)}`}>
          <span className={`file-icon ${doc.extension === "md" || doc.extension === "txt" ? "md" : doc.extension === "docx" ? "doc" : "pdf"}`}>{doc.extension.toUpperCase()}</span>
          <span className="document-name"><b>{doc.originalName}</b><small>{doc.pageCount ? `PDF · ${doc.pageCount} pages · ` : `${doc.extension.toUpperCase()} · `}{doc.chunkCount} passages · {(doc.byteSize / 1024).toFixed(0)} KiB · {new Date(doc.createdAt).toLocaleDateString()}</small></span>
        </Link>
        {doc.status === "DELETING" ? <span className="status-badge failed">Deletion pending</span> : <IndexDocumentButton documentId={doc._id} status={currentIndexStatus(doc)} compact />}
        <DocumentActions documentId={doc._id} fileName={doc.originalName} compact />
      </article>)}</div> : <div className="panel empty-documents"><b>No documents yet</b><p>Upload a PDF, DOCX, Markdown, or TXT file to create your first traceable passages.</p></div>}
    </section>
    <EvidenceSearch indexedDocumentCount={indexed} benchmarkDocumentId={benchmarkDocument?._id} />
  </>;
}
