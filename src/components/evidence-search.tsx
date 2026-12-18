"use client";

import Link from "next/link";
import { useState } from "react";
import { RetrievalBenchmark } from "@/components/retrieval-benchmark";

type SearchResult = {
  rank: number;
  document: { id: string; fileName: string; extension: string };
  passage: { chunkId: string; chunkIndex: number | null; pageStart: number | null; pageEnd: number | null; headingPath: string[]; text: string };
  context: { text: string } | null;
};

type GroundedAnswer = { text: string; insufficientEvidence: boolean; citations: number[] };
type GenerationError = { code: string; message: string };
type RetrievalMode = "dense" | "sparse" | "hybrid";

export function EvidenceSearch({ indexedDocumentCount, benchmarkDocumentId }: { indexedDocumentCount: number; benchmarkDocumentId?: string }) {
  const [question, setQuestion] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [answer, setAnswer] = useState<GroundedAnswer | null>(null);
  const [generationError, setGenerationError] = useState<GenerationError | null>(null);
  const [message, setMessage] = useState("");
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retrievalMode, setRetrievalMode] = useState<RetrievalMode>("hybrid");
  const [retrievalOnly, setRetrievalOnly] = useState(false);

  async function search(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setResults([]);
    setAnswer(null);
    setGenerationError(null);
    setSearched(false);
    try {
      const response = await fetch("/api/v1/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, retrievalMode, includeAnswer: !retrievalOnly }),
      });
      const text = await response.text();
      let payload: { data?: { results?: SearchResult[]; answer?: GroundedAnswer | null; answerError?: GenerationError | null }; error?: { message?: string } };
      try { payload = JSON.parse(text); }
      catch { throw new Error(`Server returned an unreadable response (HTTP ${response.status}).`); }
      if (!response.ok) throw new Error(payload.error?.message ?? "Evidence search failed.");
      setResults(payload.data?.results ?? []);
      setAnswer(payload.data?.answer ?? null);
      setGenerationError(payload.data?.answerError ?? null);
      setSearched(true);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Evidence search failed.");
    } finally { setBusy(false); }
  }

  return <section className="panel evidence-search">
    <div className="evidence-search-heading"><div><h2>Search evidence</h2><p>Ask a question about your indexed documents.</p></div></div>
    {benchmarkDocumentId && <RetrievalBenchmark documentId={benchmarkDocumentId} />}
    <form onSubmit={search}>
      <label htmlFor="evidence-question">What do you want to find?</label>
      <textarea id="evidence-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={2000} rows={3} placeholder="For example: How does GPS help an IoT tracker determine its location?" required disabled={busy} aria-describedby={indexedDocumentCount === 0 ? "evidence-search-hint" : undefined} />
      <div className="retrieval-options">
        <div><label htmlFor="retrieval-mode">Retrieval method</label><select id="retrieval-mode" value={retrievalMode} onChange={(event) => setRetrievalMode(event.target.value as RetrievalMode)} disabled={busy}>
          <option value="hybrid">Hybrid · Dense + BM25 with RRF</option>
          <option value="dense">Dense · Semantic similarity</option>
          <option value="sparse">Sparse · BM25 keyword search</option>
        </select></div>
        <label className="retrieval-only-option"><input type="checkbox" checked={retrievalOnly} onChange={(event) => setRetrievalOnly(event.target.checked)} disabled={busy} /> Retrieval only (skip answer generation)</label>
      </div>
      <div className="evidence-search-bottom"><button className="button primary search-submit-button" disabled={indexedDocumentCount === 0 || busy || !question.trim()} aria-label={busy ? "Searching evidence and generating an answer" : undefined} aria-busy={busy}>{busy ? <><span className="shimmer-block button-loading-shimmer" aria-hidden="true" /><span className="sr-only">Searching evidence and generating an answer</span></> : "Search"}</button></div>
    </form>
    {indexedDocumentCount === 0 && <p className="evidence-search-hint" id="evidence-search-hint">You can write a question now. Index a document before searching; indexing needs Cloudflare Workers AI credentials and a running Qdrant service.</p>}
    {message && <p className="evidence-search-error" role="alert">{message}</p>}
    {searched && retrievalOnly && <p className="evidence-search-hint" role="status">Retrieval-only run: answer generation was skipped, so this comparison uses no Groq tokens.</p>}
    {busy && <div className="evidence-search-results search-skeleton-list" role="status" aria-label="Searching evidence and generating an answer" aria-busy="true"><span className="sr-only">Searching evidence and generating an answer</span>{[0, 1, 2].map((item) => <article className="panel evidence-result-skeleton" key={item} aria-hidden="true"><span className="shimmer-block search-skeleton-meta" /><span className="shimmer-block search-skeleton-line" /><span className="shimmer-block search-skeleton-line short" /><span className="shimmer-block search-skeleton-link" /></article>)}</div>}
    {searched && answer && <section className={`generated-answer${answer.insufficientEvidence ? " insufficient" : ""}`} aria-label="Answer" aria-live="polite">
      <p className="generated-answer-text">{answer.text}</p>
      {answer.insufficientEvidence && <p className="answer-status">Evidence is limited in the indexed documents.</p>}
      {answer.citations.length > 0 && <div className="answer-sources" aria-label="Answer sources"><b>Sources</b>{answer.citations.map((rank) => {
        const result = results.find((item) => item.rank === rank);
        if (!result) return null;
        const location = result.passage.pageStart
          ? `Page ${result.passage.pageStart}${result.passage.pageEnd && result.passage.pageEnd !== result.passage.pageStart ? `–${result.passage.pageEnd}` : ""}`
          : result.passage.headingPath.join(" › ") || `Passage ${(result.passage.chunkIndex ?? 0) + 1}`;
        return <Link className="answer-citation" href={sourcePassageHref(result)} aria-label={`Open cited passage ${rank} in ${result.document.fileName}`} key={rank}>[{rank}] {result.document.fileName} · {location}</Link>;
      })}</div>}
      {!answer.insufficientEvidence && answer.citations.length === 0 && <p className="answer-source-warning" role="status">Groq didn’t return source references for this answer. Expand the retrieved evidence below to check it.</p>}
    </section>}
    {searched && generationError && <p className="answer-generation-error" role="status">{generationError.message} Expand the retrieved evidence below to inspect the passages.</p>}
    {searched && !results.length && !answer && <p className="evidence-search-hint" role="status">No passages matched this question. Try different wording or review the source documents.</p>}
    {!!results.length && <details className="evidence-source-list"><summary>Retrieved evidence <span>{results.length} passages · expand to inspect</span></summary><div className="evidence-search-results" aria-live="polite">{results.map((result) => <article className="panel evidence-result" id={`evidence-${result.rank}`} key={result.passage.chunkId}>
      <header><div><span className="result-rank">{result.rank}</span><b>{result.document.fileName}</b></div><small>{result.passage.pageStart ? `Page ${result.passage.pageStart}${result.passage.pageEnd && result.passage.pageEnd !== result.passage.pageStart ? `–${result.passage.pageEnd}` : ""}` : `Passage ${(result.passage.chunkIndex ?? 0) + 1}`}</small></header>
      {result.passage.headingPath.length > 0 && <div className="chunk-headings">{result.passage.headingPath.join(" › ")}</div>}
      <p>{result.passage.text}</p>
      {result.context && result.context.text !== result.passage.text && <details className="parent-context"><summary>Show surrounding context</summary><p>{result.context.text}</p></details>}
      <Link href={sourcePassageHref(result)}>Open source passage →</Link>
    </article>)}</div></details>}
  </section>;
}

function sourcePassageHref(result: SearchResult) {
  return `/document?id=${encodeURIComponent(result.document.id)}${result.passage.chunkIndex === null ? "" : `#passage-${result.passage.chunkIndex}`}`;
}
