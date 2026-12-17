import Link from "next/link";
import { CiteShell, SampleLabel } from "@/components/cite-shell";

const docs = [
  { icon: "PDF", name: "lewis-2020-rag-knowledge-nlp.pdf", meta: "PDF · 19 pages · 42 passages", status: "Ready", kind: "ready" },
  { icon: "PDF", name: "gao-2024-rag-survey-benchmarks.pdf", meta: "PDF · 24 pages · 68 passages", status: "Ready", kind: "ready" },
  { icon: "MD", name: "chunking-ablation-notes.md", meta: "MD · 4 sections · 11 passages", status: "Ready", kind: "ready" },
  { icon: "DOC", name: "enterprise-rag-eval-protocol.docx", meta: "DOCX · 12 pages", status: "Processing", kind: "processing" },
  { icon: "PDF", name: "scanned-appendix-1998.pdf", meta: "PDF · No selectable text layer", status: "Failed", kind: "failed" },
];

export default function WorkspacePage() {
  return <CiteShell><div className="content-wrap">
    <header className="page-heading"><div><div className="eyebrow">Research workspace</div><div className="heading-row"><h1>Retrieval Evaluation Corpus</h1><span className="count-badge">5 documents</span></div><p>Answers cite only ready documents in this collection.</p></div><button className="button primary" type="button">＋ Add documents</button></header>
    <div className="preview-bar"><span>Workspace state preview</span><div className="state-pills"><button className="active" type="button">Populated</button><button type="button">Loading</button><button type="button">Empty</button></div></div>
    <section className="panel composer"><div className="panel-top"><div><h2>Ask across your sources</h2><p>Claims are grounded in retrieved passages with page and section citations.</p></div><span className="scope">Scope: 3 ready sources</span></div><textarea aria-label="Research question" placeholder="Ask a question across your research…" rows={2} /><div className="composer-bottom"><span>Try a suggested question or write your own.</span><button className="button primary" type="button">⌕ Ask question</button></div><div className="suggestions"><span>Suggested questions</span><div><Link href="/answer">How do these papers measure retrieval quality? <b>↗</b></Link><Link href="/answer">Where do the authors disagree? <b>↗</b></Link></div></div></section>
    <section className="library"><div className="library-heading"><div><div className="heading-row"><h2>Document library</h2><span className="subtle">(3 ready · 1 processing · 1 failed)</span></div><SampleLabel /></div><input className="filter-input" placeholder="⌕  Filter documents…" aria-label="Filter documents" /></div><div className="document-list">{docs.map((doc) => <Link href="/document" className="document-row" key={doc.name}><span className={`file-icon ${doc.icon.toLowerCase()}`}>{doc.icon}</span><span className="document-name"><b>{doc.name}</b><small>{doc.meta}</small></span><span className={`status-badge ${doc.kind}`}>{doc.status}</span><span className="row-chevron">›</span></Link>)}</div></section>
  </div></CiteShell>;
}
