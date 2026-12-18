import Link from "next/link";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
import { CiteLogo } from "@/components/cite-logo";
import { authConfigurationReady } from "@/lib/auth";
import { SignInLoadingSkeleton } from "@/components/loading-skeletons";

type SignInPageProps = { searchParams: Promise<{ status?: string }> };

export default function SignInPage({ searchParams }: SignInPageProps) {
  return <Suspense fallback={<SignInLoadingSkeleton />}><SignInPanel searchParams={searchParams} /></Suspense>;
}

async function SignInPanel({ searchParams }: SignInPageProps) {
  const { status } = await searchParams;

  return <main className="auth-page">
    <header className="auth-header"><Link className="brand" href="/sign-in"><CiteLogo/><span>CiteTrace<small>Evidence Research</small></span></Link></header>
    <section className="panel auth-card">
      <div className="auth-intro"><h1>Sign in to CiteTrace</h1><p>Access your document collections and grounded citations.</p></div>
      {!authConfigurationReady && <p className="auth-error" role="status">Authentication is not configured yet. Copy <code>.env.example</code> to <code>.env.local</code>, set a MongoDB connection string and a random secret of at least 32 characters, then restart the app.</p>}
      {status === "unavailable" && <p className="auth-error" role="status">CiteTrace could not check your session because the database connection failed. Your session may still be active. Once MongoDB is reachable, <Link href="/workspace">retry the session check</Link>.</p>}
      <AuthForm disabled={!authConfigurationReady} />
      <p className="privacy-note">Your account and session are stored through Better Auth and MongoDB.</p>
      <small className="auth-foot">CiteTrace · Grounded document synthesis with traceable citations</small>
    </section>
    <footer className="auth-disclaimer">Email verification and password recovery need email delivery configuration, which is not enabled yet.</footer>
  </main>;
}
