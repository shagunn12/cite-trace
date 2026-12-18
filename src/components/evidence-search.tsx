"use client";

import Link from "next/link";
import { useState } from "react";

type SearchResult = {
  rank: number;
  document: { id: string; fileName: string; extension: string };
  passage: { chunkId: string; chunkIndex: number | null; pageStart: number | null; pageEnd: number | null; headingPath: string[]; text: string };
  context: { text: string } | null;
};

export function EvidenceSearch({ indexedDocumentCount }: { indexedDocumentCount: number }) {
  const [question, setQuestion] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [message, setMessage] = useState("");
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);

  async function search(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setResults([]);
    setSearched(false);
    try {
      const response = await fetch("/api/v1/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const text = await response.text();
      let payload: { data?: { results?: SearchResult[] }; error?: { message?: string } };
      try { payload = JSON.parse(text); }
      catch { throw new Error(`Server returned an unreadable response (HTTP ${response.status}).`); }
      if (!response.ok) throw new Error(payload.error?.message ?? "Evidence search failed.");
      setResults(payload.data?.results ?? []);
      setSearched(true);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Evidence search failed.");
    } finally { setBusy(false); }
  }

  return <section className="panel evidence-search">
    <div className="evidence-search-heading"><div><span className="eyebrow">Step 3 · Search evidence</span><h2>Search your evidence</h2><p>Find precise child passages and inspect their surrounding document context.</p></div><span className="count-badge">{indexedDocumentCount} searchable</span></div>
    <form onSubmit={search}>
      <label htmlFor="evidence-question">What do you want to find?</label>
      <textarea id="evidence-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={2000} rows={3} placeholder="For example: How does GPS help an IoT tracker determine its location?" required disabled={busy} aria-describedby={indexedDocumentCount === 0 ? "evidence-search-hint" : undefined} />
      <div className="evidence-search-bottom"><small>Retrieval returns source passages only. Answer generation is a later step.</small><button className="button primary search-submit-button" disabled={indexedDocumentCount === 0 || busy || !question.trim()} aria-label={busy ? "Searching evidence" : undefined} aria-busy={busy}>{busy ? <><span className="shimmer-block button-loading-shimmer" aria-hidden="true" /><span className="sr-only">Searching evidence</span></> : "Search evidence"}</button></div>
    </form>
    {indexedDocumentCount === 0 && <p className="evidence-search-hint" id="evidence-search-hint">You can write a question now. Index a document before searching; indexing needs Cloudflare Workers AI credentials and a running Qdrant service.</p>}
    {message && <p className="evidence-search-error" role="alert">{message}</p>}
    {busy && <div className="evidence-search-results search-skeleton-list" role="status" aria-label="Searching evidence" aria-busy="true"><span className="sr-only">Searching evidence</span>{[0, 1, 2].map((item) => <article className="panel evidence-result-skeleton" key={item} aria-hidden="true"><span className="shimmer-block search-skeleton-meta" /><span className="shimmer-block search-skeleton-line" /><span className="shimmer-block search-skeleton-line short" /><span className="shimmer-block search-skeleton-link" /></article>)}</div>}
    {searched && !results.length && <p className="evidence-search-hint" role="status">No passages matched this question. Try different wording or review the source documents.</p>}
    {!!results.length && <div className="evidence-search-results" aria-live="polite"><div className="evidence-results-heading">Retrieved passages <span>{results.length} results</span></div>{results.map((result) => <article className="panel evidence-result" key={result.passage.chunkId}>
      <header><div><span className="result-rank">{result.rank}</span><b>{result.document.fileName}</b></div><small>{result.passage.pageStart ? `Page ${result.passage.pageStart}${result.passage.pageEnd && result.passage.pageEnd !== result.passage.pageStart ? `–${result.passage.pageEnd}` : ""}` : `Passage ${(result.passage.chunkIndex ?? 0) + 1}`}</small></header>
      {result.passage.headingPath.length > 0 && <div className="chunk-headings">{result.passage.headingPath.join(" › ")}</div>}
      <p>{result.passage.text}</p>
      {result.context && result.context.text !== result.passage.text && <details className="parent-context"><summary>Show surrounding context</summary><p>{result.context.text}</p></details>}
      <Link href={`/document?id=${encodeURIComponent(result.document.id)}${result.passage.chunkIndex === null ? "" : `#passage-${result.passage.chunkIndex}`}`}>Open source passage →</Link>
    </article>)}</div>}
  </section>;
}
