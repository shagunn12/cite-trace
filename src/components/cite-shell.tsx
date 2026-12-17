import Link from "next/link";
import { CiteLogo } from "@/components/cite-logo";
import { AccountMenu } from "@/components/account-menu";

type CiteShellProps = { children: React.ReactNode };

export function CiteShell({ children }: CiteShellProps) {
  return (
    <div className="app-frame">
      <aside className="sidebar">
        <Link className="brand" href="/workspace"><CiteLogo/><span>CiteTrace<small>Sample UI</small></span></Link>
        <nav className="side-nav" aria-label="Primary navigation">
          <Link className="nav-link selected" href="/workspace" aria-current="page"><span>⌕</span>Research</Link>
        </nav>
        <AccountMenu />
      </aside>
      <div className="mobile-brand"><Link className="brand" href="/workspace"><CiteLogo/>CiteTrace</Link><Link className="mobile-menu" href="/workspace">☰</Link></div>
      <main className="main-content">{children}</main>
    </div>
  );
}

export function SampleLabel() { return <span className="sample-label">Sample UI content</span>; }
