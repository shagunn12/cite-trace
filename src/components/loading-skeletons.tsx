export function SignInLoadingSkeleton() {
  return <main className="auth-page" aria-busy="true" aria-label="Loading sign-in screen">
    <header className="auth-header"><span className="auth-brand-skeleton" aria-hidden="true"><span className="shimmer-block auth-logo-shimmer" /><span className="auth-brand-copy-shimmer"><i className="shimmer-block" /><i className="shimmer-block" /></span></span></header>
    <section className="panel auth-card auth-loading-skeleton" aria-hidden="true">
      <div className="auth-intro auth-loading-intro"><span className="shimmer-block auth-title-shimmer" /><span className="shimmer-block auth-copy-shimmer" /></div>
      <span className="shimmer-block auth-tabs-shimmer" />
      <div className="auth-form auth-loading-form">
        <div className="auth-loading-field"><span className="shimmer-block auth-label-shimmer" /><span className="shimmer-block auth-input-shimmer" /></div>
        <div className="auth-loading-field"><span className="shimmer-block auth-label-shimmer" /><span className="shimmer-block auth-input-shimmer" /></div>
        <span className="shimmer-block auth-forgot-shimmer" />
        <span className="shimmer-block auth-submit-shimmer" />
      </div>
      <span className="shimmer-block auth-privacy-shimmer" />
      <span className="shimmer-block auth-foot-shimmer" />
    </section>
    <footer className="auth-disclaimer" aria-hidden="true"><span className="auth-disclaimer-skeleton"><i className="shimmer-block auth-disclaimer-shimmer" /><i className="shimmer-block auth-disclaimer-shimmer auth-disclaimer-second-line" /></span></footer>
    <span className="sr-only" role="status">Loading sign-in screen</span>
  </main>;
}

export function WorkspaceLoadingSkeleton() {
  return <div className="app-frame workspace-loading-skeleton" aria-busy="true" aria-label="Loading workspace">
    <aside className="sidebar" aria-hidden="true"><span className="shimmer-block workspace-brand-shimmer" /><span className="shimmer-block workspace-nav-shimmer" /></aside>
    <div className="mobile-brand" aria-hidden="true"><span className="shimmer-block mobile-brand-shimmer" /></div>
    <main className="main-content" aria-hidden="true"><div className="content-wrap">
      <header className="page-heading loading-heading"><span className="shimmer-block loading-eyebrow-shimmer" /><span className="shimmer-block loading-title-shimmer" /><span className="shimmer-block loading-subtitle-shimmer" /></header>
      <section className="panel loading-panel-shimmer"><span className="shimmer-block loading-section-title-shimmer" /><span className="shimmer-block loading-line-shimmer" /><span className="shimmer-block loading-control-shimmer" /></section>
      <section className="panel loading-panel-shimmer"><span className="shimmer-block loading-section-title-shimmer" /><span className="shimmer-block loading-search-shimmer" /></section>
      <section className="loading-list-shimmer"><span className="shimmer-block loading-row-shimmer" /><span className="shimmer-block loading-row-shimmer" /><span className="shimmer-block loading-row-shimmer" /></section>
    </div></main>
    <span className="sr-only" role="status">Loading workspace</span>
  </div>;
}
