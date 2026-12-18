import Link from "next/link";
import { CiteLogo } from "@/components/cite-logo";
import { AccountMenu } from "@/components/account-menu";
import { SidebarNav } from "@/components/sidebar-nav";

type CiteShellProps = { children: React.ReactNode };

export function CiteShell({ children }: CiteShellProps) {
  return (
    <div className="app-frame">
      <aside className="sidebar">
        <Link className="brand" href="/workspace"><CiteLogo/><span>CiteTrace<small>Sample UI</small></span></Link>
        <SidebarNav />
        <AccountMenu />
      </aside>
      <div className="mobile-brand"><Link className="brand" href="/workspace"><CiteLogo/>CiteTrace</Link><Link className="mobile-menu" href="/library">Library</Link></div>
      <main className="main-content">{children}</main>
    </div>
  );
}

export function SampleLabel() { return <span className="sample-label">Sample UI content</span>; }
