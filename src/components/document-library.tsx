"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { DocumentActions } from "@/components/document-actions";
import { IndexDocumentButton } from "@/components/index-document-button";

type DocumentItem = { id: string; originalName: string; extension: string; byteSize: number; status: string; indexStatus?: string; chunkCount: number; pageCount: number | null; createdAt: string };

function highlightMatch(text: string, query: string) {
  const term = query.trim();
  if (!term) return text;
  const lowerText = text.toLocaleLowerCase();
  const lowerTerm = term.toLocaleLowerCase();
  const parts: ReactNode[] = [];
  let cursor = 0;
  let match = lowerText.indexOf(lowerTerm, cursor);
  while (match !== -1) {
    if (match > cursor) parts.push(text.slice(cursor, match));
    parts.push(<mark className="library-match" key={`${match}-${cursor}`}>{text.slice(match, match + term.length)}</mark>);
    cursor = match + term.length;
    match = lowerText.indexOf(lowerTerm, cursor);
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

export function DocumentLibrary({ documents }: { documents: DocumentItem[] }) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => documents.filter((doc) => doc.originalName.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())), [documents, query]);
  const days = useMemo(() => {
    const map = new Map<string, { label: string; documents: DocumentItem[] }>();
    for (const doc of filtered) {
      const date = new Date(doc.createdAt);
      const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
      if (!map.has(key)) map.set(key, { label: `${date.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })} · ${date.toLocaleDateString(undefined, { weekday: "long" })}`, documents: [] });
      map.get(key)!.documents.push(doc);
    }
    return [...map.values()];
  }, [filtered]);

  return <>
    <label className="library-search"><input className="filter-input" aria-label="Search documents" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by file name…" /></label>
    {days.length ? <div className="library-days">{days.map((day) => <section className="library-day" key={day.label}>
      <h2 className="library-day-heading">{day.label}</h2>
      <div className="document-list">{day.documents.map((doc) => <article className="document-row" key={doc.id}>
        <Link className="document-open" href={`/document?id=${encodeURIComponent(doc.id)}`}>
          <span className={`file-icon ${doc.extension === "md" || doc.extension === "txt" ? "md" : doc.extension === "docx" ? "doc" : "pdf"}`}>{doc.extension.toUpperCase()}</span>
          <span className="document-name"><b>{highlightMatch(doc.originalName, query)}</b><small>{doc.pageCount ? `PDF · ${doc.pageCount} pages · ` : `${doc.extension.toUpperCase()} · `}{doc.chunkCount} passages · {(doc.byteSize / 1024).toFixed(0)} KiB</small></span>
        </Link>
        {doc.status === "DELETING" ? <span className="status-badge failed">Deletion pending</span> : <IndexDocumentButton documentId={doc.id} status={doc.indexStatus} compact />}
        <DocumentActions documentId={doc.id} fileName={doc.originalName} compact />
      </article>)}</div>
    </section>)}</div> : <div className="panel empty-documents"><b>{query ? "No matching documents" : "No documents yet"}</b><p>{query ? "Try another file name." : "Upload a PDF, DOCX, Markdown, or TXT file and it will appear here."}</p></div>}
  </>;
}
