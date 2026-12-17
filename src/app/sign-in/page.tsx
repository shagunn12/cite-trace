import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { io } from "next/cache";
import { AuthForm } from "@/components/auth-form";
import { CiteLogo } from "@/components/cite-logo";
import { authConfigurationReady } from "@/lib/auth";
import { getServerSession } from "@/lib/server-session";

type SignInPageProps = { searchParams: Promise<{ status?: string }> };

export default function SignInPage({ searchParams }: SignInPageProps) {
  return <Suspense fallback={<main className="auth-page"><p className="privacy-note">Loading sign-in…</p></main>}><SignInPanel searchParams={searchParams} /></Suspense>;
}

async function SignInPanel({ searchParams }: SignInPageProps) {
  const { status } = await searchParams;
  let databaseAvailable = authConfigurationReady;
  if (databaseAvailable) {
    try {
      // Better Auth reads the current time while checking the session. Keep that
      // request-specific work out of the prerendered sign-in shell.
      await io();
      if (await getServerSession()) redirect("/workspace");
    } catch {
      databaseAvailable = false;
    }
  }

  return <main className="auth-page">
    <header className="auth-header"><Link className="brand" href="/sign-in"><CiteLogo/><span>CiteTrace<small>Evidence Research</small></span></Link></header>
    <section className="panel auth-card">
      <div className="auth-intro"><h1>Sign in to CiteTrace</h1><p>Access your document collections and grounded citations.</p></div>
      {!authConfigurationReady && <p className="auth-error" role="status">Authentication is not configured yet. Copy <code>.env.example</code> to <code>.env.local</code>, set a MongoDB connection string and a random secret of at least 32 characters, then restart the app.</p>}
      {authConfigurationReady && (!databaseAvailable || status === "unavailable") && <p className="auth-error" role="status">CiteTrace cannot reach MongoDB. Check that your database is running and that <code>MONGODB_URI</code> in <code>.env.local</code> is correct.</p>}
      <AuthForm disabled={!authConfigurationReady || !databaseAvailable} />
      <p className="privacy-note">Your account and session are stored through Better Auth and MongoDB.</p>
      <small className="auth-foot">CiteTrace · Grounded document synthesis with traceable citations</small>
    </section>
    <footer className="auth-disclaimer">Email verification and password recovery need email delivery configuration, which is not enabled yet.</footer>
  </main>;
}
