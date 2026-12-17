"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function AccountMenu() {
  const { data: session } = authClient.useSession();
  const [pending, setPending] = useState(false);
  const name = session?.user.name || session?.user.email || "Researcher";
  const initials = name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "R";

  async function logout() {
    setPending(true);
    await authClient.signOut({ fetchOptions: { onSuccess: () => window.location.replace("/sign-in") } });
    setPending(false);
  }

  return <div className="profile">
    <span className="avatar">{initials}</span>
    <span className="profile-copy"><b>{name}</b><small>{session?.user.email}</small></span>
    <button className="logout-button" type="button" onClick={logout} disabled={pending} aria-label="Sign out" title="Sign out">{pending ? "…" : "↪"}</button>
  </div>;
}
