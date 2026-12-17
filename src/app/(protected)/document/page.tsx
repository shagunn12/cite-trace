import Link from "next/link";
import { notFound } from "next/navigation";
import { CiteShell } from "@/components/cite-shell";
import { getServerSession } from "@/lib/server-session";
import { getDatabase } from "@/lib/mongodb";
import type { Document as MongoDocument } from "mongodb";
import { DocumentActions } from "@/components/document-actions";
interface AppDbDocument extends MongoDocument { _id: string; index: number; text: string; pageStart: number | null; pageEnd: number | null; headingPath: string[]; charStart: number; charEnd: number; ownerId: string; documentId: string; originalName: string; extension: string; pageCount: number | null }

export default async function DocumentPage({ searchParams }: PageProps<"/document">) {
  const { id } = await searchParams;
  const documentId = Array.isArray(id) ? id[0] : id;
  const session = await getServerSession();
  if (!session || !documentId) notFound();
  const db = await getDatabase();
  const document = await db.collection<AppDbDocument>("documents").findOne({ _id: documentId, ownerId: session.user.id });
  if (!document) notFound();
  const chunks = await db.collection<AppDbDocument>("document_chunks").find({ documentId, ownerId: session.user.id }).sort({ index: 1 }).toArray();
  return <CiteShell active="documents"><div className="content-wrap document-page">
    <div className="breadcrumbs"><Link href="/workspace">← Document library</Link><span>/</span><span>Chunk preview</span></div>
    <header className="document-heading"><div><span className="eyebrow">{document.extension.toUpperCase()} · {document.pageCount ? `${document.pageCount} pages` : "Text source"}</span><h1>{document.originalName}</h1><p>Extracted text preview before embedding and indexing.</p></div><div className="document-header-actions"><span className="status-badge ready">{chunks.length} passages</span><DocumentActions documentId={documentId} fileName={document.originalName} /></div></header>
    {document.processing && <section className="panel processing-summary"><h2>Processing summary</h2><dl><div><dt>Source text</dt><dd>{document.processing.sourceCharacters.toLocaleString()} characters</dd></div><div><dt>After cleanup</dt><dd>{document.processing.cleanedCharacters.toLocaleString()} characters</dd></div><div><dt>Normalized</dt><dd>{document.processing.removedCharacters.toLocaleString()} characters</dd></div><div><dt>Pages retained</dt><dd>{document.processing.retainedPageCount}{document.processing.blankPages ? ` · ${document.processing.blankPages} blank` : ""}</dd></div><div><dt>Chunking</dt><dd>{document.processing.chunkSizeCharacters} chars · {document.processing.overlapCharacters} overlap</dd></div></dl><p>Cleanup normalizes Unicode and line endings, removes control characters and repeated whitespace, and repairs likely line-wrap hyphenation. Original files remain unchanged.</p></section>}
    <section className="chunk-preview-list">{chunks.map((chunk) => <article className="panel chunk-preview" key={chunk._id}><header><b>Passage {chunk.index + 1}</b><span>{chunk.pageStart ? `Page ${chunk.pageStart}` : `${chunk.charStart}–${chunk.charEnd} characters`}</span></header>{chunk.headingPath?.length > 0 && <div className="chunk-headings">{chunk.headingPath.join(" › ")}</div>}<p>{chunk.text}</p></article>)}</section>
  </div></CiteShell>;
}
