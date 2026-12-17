import Link from "next/link";
import { CiteLogo } from "@/components/cite-logo";
import { AccountMenu } from "@/components/account-menu";

type CiteShellProps = { children: React.ReactNode; active?: "workspace" | "documents" };

export function CiteShell({ children, active = "workspace" }: CiteShellProps) {
  return (
    <div className="app-frame">
      <aside className="sidebar">
        <Link className="brand" href="/workspace"><CiteLogo/><span>CiteTrace<small>Sample UI</small></span></Link>
        <label className="side-label" htmlFor="collection">Active collection</label>
        <select id="collection" className="collection-select" defaultValue="retrieval"><option value="retrieval">Retrieval Evaluation Corpus (5)</option><option>Clinical Trial Synthesis (8)</option><option>EU AI Act Compliance (12)</option></select>
        <nav className="side-nav" aria-label="Primary navigation">
          <Link className={active === "workspace" ? "nav-link selected" : "nav-link"} href="/workspace"><span>⌕</span>Research</Link>
          <Link className={active === "documents" ? "nav-link selected" : "nav-link"} href="/document"><span>▤</span>Documents</Link>
          <a className="nav-link" href="#settings"><span>⚙</span>Settings</a>
        </nav>
        <AccountMenu />
      </aside>
      <div className="mobile-brand"><Link className="brand" href="/workspace"><CiteLogo/>CiteTrace</Link><Link className="mobile-menu" href="/workspace">☰</Link></div>
      <main className="main-content">{children}</main>
    </div>
  );
}

export function SampleLabel() { return <span className="sample-label">Sample UI content</span>; }
