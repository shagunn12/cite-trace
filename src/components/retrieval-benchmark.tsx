"use client";

import { useState } from "react";

type Mode = "dense" | "sparse" | "hybrid";
type BenchmarkReport = {
  dataset: string;
  generatedAt: string;
  sourceFile: string;
  embeddingModel: string;
  sparseEncoder: string;
  vectorCollection: string;
  topK: number;
  rrfRankConstant: number;
  summary: Record<Mode, { hitAt8: number; total: number; hitRateAt8: number; mrrAt8: number; ndcgAt8: number }>;
  questions: Array<{ id: string; category: string; question: string; evidenceAnchor: string; bestRank: Record<Mode, number | null> }>;
};

export function RetrievalBenchmark({ documentId }: { documentId: string }) {
  const [report, setReport] = useState<BenchmarkReport | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function runBenchmark() {
    setBusy(true);
    setError("");
    setReport(null);
    try {
      const response = await fetch("/api/v1/evaluations/retrieval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId }),
      });
      const text = await response.text();
      let payload: { data?: BenchmarkReport; error?: { message?: string } };
      try { payload = JSON.parse(text); }
      catch { throw new Error(`Server returned an unreadable response (HTTP ${response.status}).`); }
      if (!response.ok || !payload.data) throw new Error(payload.error?.message ?? "The retrieval benchmark failed.");
      setReport(payload.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The retrieval benchmark failed.");
    } finally {
      setBusy(false);
    }
  }

  function downloadReport() {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `citetrace-retrieval-${report.dataset}-${new Date(report.generatedAt).toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return <div className="retrieval-benchmark">
    <div className="retrieval-benchmark-action"><div><b>Compare retrieval methods</b><small>Run the same 33 labeled questions with no answer-generation calls.</small></div><button className="button secondary" type="button" onClick={runBenchmark} disabled={busy} aria-busy={busy}>{busy ? "Running benchmark…" : "Run benchmark"}</button></div>
    {error && <p className="evidence-search-error" role="alert">{error}</p>}
    {report && <section className="retrieval-benchmark-results" aria-live="polite">
      <div className="retrieval-benchmark-summary"><div><b>{report.sourceFile}</b><small>{report.questions.length} questions · top {report.topK} · RRF k={report.rrfRankConstant}</small></div><button className="button secondary" type="button" onClick={downloadReport}>Download report</button></div>
      <div className="retrieval-metrics-grid">{(["dense", "sparse", "hybrid"] as const).map((mode) => <article className={`retrieval-metric ${mode}`} key={mode}>
        <b>{mode === "dense" ? "Dense" : mode === "sparse" ? "Sparse BM25" : "Hybrid RRF"}</b>
        <strong>{report.summary[mode].hitAt8}/{report.summary[mode].total}</strong>
        <small>Hit@8 · MRR {report.summary[mode].mrrAt8.toFixed(3)} · nDCG {report.summary[mode].ndcgAt8.toFixed(3)}</small>
      </article>)}</div>
      <details className="retrieval-benchmark-details"><summary>Question-by-question evidence ranks</summary><div className="retrieval-benchmark-table-wrap"><table><thead><tr><th>Question</th><th>Dense</th><th>BM25</th><th>RRF</th></tr></thead><tbody>{report.questions.map((question) => <tr key={question.id}><td><b>{question.id}</b><small>{question.question}</small></td><td>{formatRank(question.bestRank.dense)}</td><td>{formatRank(question.bestRank.sparse)}</td><td>{formatRank(question.bestRank.hybrid)}</td></tr>)}</tbody></table></div></details>
      <p className="retrieval-benchmark-note">Scores measure whether the labeled evidence passage appears in the top results. They measure retrieval only; answer faithfulness and citation support need a separate review.</p>
    </section>}
  </div>;
}

function formatRank(rank: number | null) {
  return rank === null ? "—" : `#${rank}`;
}
