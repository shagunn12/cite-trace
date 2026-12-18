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
    <div className="auth-layout">
      <section className="auth-story" aria-labelledby="auth-story-title">
        <header className="auth-header"><Link className="brand" href="/sign-in"><CiteLogo/><span>CiteTrace<small>Evidence Research</small></span></Link></header>
        <div className="auth-story-content">
          <span className="auth-story-kicker"><i aria-hidden="true" /> Your documents, made searchable</span>
          <h2 id="auth-story-title">Find the passage.<br/><em>Follow its source.</em></h2>
          <p>Search across your PDFs, documents, Markdown, and text files. Inspect each matching passage with its page or section context close at hand.</p>
          <div className="auth-evidence-card" aria-hidden="true">
            <div className="auth-evidence-card-header"><span>Retrieved passage</span><span className="auth-result-rank">01</span></div>
            <div className="auth-evidence-excerpt"><i /><i /><i /></div>
            <div className="auth-evidence-source"><span className="auth-file-mark">PDF</span><span>Source document</span><b>Page 04</b></div>
          </div>
          <ul className="auth-feature-list">
            <li><span>01</span><div><b>Search across files</b><small>Find passages in your uploaded sources.</small></div></li>
            <li><span>02</span><div><b>Trace every result</b><small>Keep page and heading references in view.</small></div></li>
          </ul>
        </div>
      </section>
      <section className="panel auth-card">
        <div className="auth-intro"><h1>Sign in to CiteTrace</h1><p>Access your document collections and research.</p></div>
        {!authConfigurationReady && <p className="auth-error" role="status">Authentication is not configured yet. Copy <code>.env.example</code> to <code>.env.local</code>, set a MongoDB connection string and a random secret of at least 32 characters, then restart the app.</p>}
        {status === "unavailable" && <p className="auth-error" role="status">CiteTrace could not check your session because the database connection failed. Your session may still be active. Once MongoDB is reachable, <Link href="/workspace">retry the session check</Link>.</p>}
        <AuthForm disabled={!authConfigurationReady} />
        <p className="privacy-note">Your account and session are stored securely with MongoDB.</p>
        <small className="auth-foot">CiteTrace · Evidence you can trace back to its source</small>
      </section>
    </div>
    <footer className="auth-disclaimer">Email verification and password recovery need email delivery configuration, which is not enabled yet.</footer>
  </main>;
}
