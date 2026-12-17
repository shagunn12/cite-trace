import Link from "next/link";
import { CiteShell, SampleLabel } from "@/components/cite-shell";

const evidence = [
  ["[1]", "lewis-2020-rag-knowledge-nlp.pdf", "p. 4 · §3.1", "We split each Wikipedia article into disjoint 100-word chunks, yielding 21M documents. Dense Passage Retrieval encodes both query and chunk into a 768-dimensional vector."],
  ["[2]", "gao-2024-rag-survey-benchmarks.pdf", "p. 11 · §4.2", "Short fixed-size chunks can truncate multi-sentence technical claims; 256–512 token windows improve faithfulness across domain benchmarks."],
  ["[3]", "lewis-2020-rag-knowledge-nlp.pdf", "p. 7 · §4.1", "On TriviaQA and Natural Questions, dense retrieval surpasses BM25 without requiring lexical term overlap."],
  ["[4]", "chunking-ablation-notes.md", "§2 · Results", "Dense-only Recall@5 fell 11.4% for exact-match acronyms; hybrid RRF recovered the baseline recall."],
];

export default function AnswerPage() {
 return <CiteShell><div className="content-wrap answer-wrap">
   <div className="breadcrumbs"><Link href="/workspace">← Back to Research Workspace</Link><SampleLabel /></div>
   <header className="answer-title"><span className="eyebrow">Retrieval Evaluation Corpus</span><h1>Where do the authors disagree on chunking and retrieval quality?</h1></header>
   <div className="notice warning"><b>Sources conflict</b><span>Sources differ on optimal chunk size. One document is still processing and is excluded from this synthesis.</span></div>
   <div className="answer-grid"><section className="answer-column"><article className="panel answer-card"><div className="panel-top"><h2>Grounded answer</h2><button className="button secondary" type="button">⌁ Inspect retrieval</button></div><SampleLabel/><p>The indexed papers agree that dense retrieval improves open-domain recall over lexical baselines when paired with learned passage encoders <a className="citation" href="#evidence-1">[1]</a>, but they differ on how passage granularity and hybrid scoring affect downstream faithfulness.</p><p><b>Chunk size.</b> Lewis et al. use uniform 100-word blocks <a className="citation" href="#evidence-1">[1]</a>. Gao et al. report that short chunks can sever technical definitions and recommend 256–512 token windows <a className="citation" href="#evidence-2">[2]</a>.</p><p><b>Dense versus hybrid retrieval.</b> Dense retrieval performs well on general benchmarks <a className="citation" href="#evidence-3">[3]</a>, while the ablation notes show lower recall for exact-match acronyms without combining dense and lexical rankings with RRF <a className="citation" href="#evidence-4">[4]</a>.</p><form className="follow-up"><input placeholder="Ask a follow-up question…" aria-label="Ask a follow-up question"/><button className="button primary" type="button">Send</button></form></article></section>
   <aside className="evidence-column" id="evidence"><div className="heading-row"><h2>Evidence</h2><span className="subtle">4 passages · 3 sources</span></div>{evidence.map((item,i)=><article className="panel evidence-card" id={`evidence-${i+1}`} key={item[0]}><div className="evidence-meta"><b>{item[0]}</b><span>{item[1]}</span></div><small>{item[2]} · Passage {i===0?14:i===1?31:i===2?27:6}</small><p>“{item[3]}”</p><Link href="/document">View in document →</Link></article>)}</aside></div>
 </div></CiteShell>;
}
