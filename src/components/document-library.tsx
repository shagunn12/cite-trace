"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { DocumentActions } from "@/components/document-actions";
import { IndexDocumentButton } from "@/components/index-document-button";

type DocumentItem = { id: string; originalName: string; extension: string; byteSize: number; status: string; indexStatus?: string; chunkCount: number; pageCount: number | null; createdAt: string };

export function DocumentLibrary({ documents }: { documents: DocumentItem[] }) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => documents.filter((doc) => doc.originalName.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())), [documents, query]);
  const groups = useMemo(() => {
    const map = new Map<string, { label: string; documents: DocumentItem[] }>();
    for (const doc of filtered) {
      const date = new Date(doc.createdAt);
      const key = `${date.getFullYear()}-${date.getMonth()}`;
      if (!map.has(key)) map.set(key, { label: date.toLocaleDateString(undefined, { month: "long", year: "numeric" }), documents: [] });
      map.get(key)!.documents.push(doc);
    }
    return [...map.values()];
  }, [filtered]);

  return <>
    <label className="library-search"><span>Search documents</span><input className="filter-input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by file name…" /></label>
    {groups.length ? <div className="month-groups">{groups.map((group) => <section className="month-group" key={group.label}>
      <header className="month-group-heading"><h2>{group.label}</h2><span>{group.documents.length} {group.documents.length === 1 ? "document" : "documents"}</span></header>
      <div className="document-list">{group.documents.map((doc) => <article className="document-row" key={doc.id}>
        <Link className="document-open" href={`/document?id=${encodeURIComponent(doc.id)}`}>
          <span className={`file-icon ${doc.extension === "md" || doc.extension === "txt" ? "md" : doc.extension === "docx" ? "doc" : "pdf"}`}>{doc.extension.toUpperCase()}</span>
          <span className="document-name"><b>{doc.originalName}</b><small>{doc.pageCount ? `PDF · ${doc.pageCount} pages · ` : `${doc.extension.toUpperCase()} · `}{doc.chunkCount} passages · {(doc.byteSize / 1024).toFixed(0)} KiB · {new Date(doc.createdAt).toLocaleDateString()}</small></span>
        </Link>
        {doc.status === "DELETING" ? <span className="status-badge failed">Deletion pending</span> : <IndexDocumentButton documentId={doc.id} status={doc.indexStatus} compact />}
        <DocumentActions documentId={doc.id} fileName={doc.originalName} compact />
      </article>)}</div>
    </section>)}</div> : <div className="panel empty-documents"><b>{query ? "No matching documents" : "No documents yet"}</b><p>{query ? "Try another file name." : "Upload a PDF, DOCX, Markdown, or TXT file and it will appear here."}</p></div>}
  </>;
}
