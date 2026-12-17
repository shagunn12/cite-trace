import Link from "next/link";
import { CiteShell } from "@/components/cite-shell";

export default function AnswerPage() {
  return <CiteShell><div className="content-wrap answer-wrap">
    <div className="breadcrumbs"><Link href="/workspace">← Back to Research Workspace</Link></div>
    <section className="panel answer-card">
      <span className="eyebrow">Next RAG milestone</span>
      <h1>Evidence-grounded answers are not connected yet</h1>
      <p>Dense retrieval can now find passages from indexed documents. The next step is to send those passages to the answer model, require citations to retrieved evidence, and handle questions the documents cannot answer.</p>
      <Link className="button primary" href="/workspace">Search your evidence</Link>
    </section>
  </div></CiteShell>;
}
