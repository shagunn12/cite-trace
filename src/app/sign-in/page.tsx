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
    <header className="auth-brand-header"><Link className="brand" href="/sign-in"><CiteLogo/><span>CiteTrace<small>Evidence Research</small></span></Link></header>
    <div className="auth-layout">
      <section className="panel auth-card" aria-label="Account access">
        {!authConfigurationReady && <p className="auth-error" role="status">Authentication is not configured yet. Copy <code>.env.example</code> to <code>.env.local</code>, set a MongoDB connection string and a random secret of at least 32 characters, then restart the app.</p>}
        {status === "unavailable" && <p className="auth-error" role="status">CiteTrace could not check your session because the database connection failed. Your session may still be active. Once MongoDB is reachable, <Link href="/workspace">retry the session check</Link>.</p>}
        <AuthForm disabled={!authConfigurationReady} />
        <p className="privacy-note">Your documents and research are scoped to your account.</p>
      </section>
      <section className="auth-story" aria-labelledby="auth-story-title">
        <div className="auth-story-content">
          <span className="auth-story-kicker"><i aria-hidden="true" /> Your documents, made searchable</span>
          <h2 id="auth-story-title">Find the evidence.<br/><em>Follow its source.</em></h2>
          <p>Search across your files. Check each result against its source.</p>
          <div className="auth-visual" aria-hidden="true">
            <svg viewBox="0 0 520 250" role="presentation">
              <rect x="22" y="36" width="146" height="180" rx="15" fill="#F6F8F5" stroke="#D8E2DB" strokeWidth="2" />
              <path d="M54 80h78M54 101h62M54 144h76M54 166h48" stroke="#C7D4CB" strokeWidth="7" strokeLinecap="round" />
              <path d="M44 122h92" stroke="#85AE95" strokeWidth="14" strokeLinecap="round" opacity=".45" />
              <circle cx="219" cy="126" r="4" fill="#82A990" /><circle cx="240" cy="126" r="4" fill="#82A990" /><circle cx="261" cy="126" r="4" fill="#82A990" />
              <rect x="298" y="54" width="198" height="144" rx="15" fill="white" stroke="#D8E2DB" strokeWidth="2" />
              <circle cx="342" cy="98" r="20" fill="#DDECE2" />
              <path d="M357 113l13 13" stroke="#285A43" strokeWidth="6" strokeLinecap="round" />
              <path d="M384 88h81M384 109h62M326 153h140M326 174h99" stroke="#D7E1DA" strokeWidth="7" strokeLinecap="round" />
              <path d="M321 132h125" stroke="#82A990" strokeWidth="14" strokeLinecap="round" opacity=".42" />
            </svg>
          </div>
        </div>
      </section>
    </div>
    <footer className="auth-disclaimer">Email verification and password recovery need email delivery configuration, which is not enabled yet.</footer>
  </main>;
}
