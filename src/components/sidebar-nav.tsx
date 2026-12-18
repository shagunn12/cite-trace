"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function SidebarNav() {
  const pathname = usePathname();
  return <nav className="side-nav" aria-label="Primary navigation">
    <Link className={`nav-link ${pathname === "/workspace" || pathname === "/answer" ? "selected" : ""}`} href="/workspace" aria-current={pathname === "/workspace" ? "page" : undefined}><span>⌕</span>Research</Link>
    <Link className={`nav-link ${pathname === "/library" || pathname === "/document" ? "selected" : ""}`} href="/library" aria-current={pathname === "/library" ? "page" : undefined}><span>▤</span>Library</Link>
  </nav>;
}
