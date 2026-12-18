export function SignInLoadingSkeleton() {
  return <main className="auth-page" aria-busy="true" aria-label="Loading sign-in screen">
    <div className="auth-layout">
      <section className="auth-story auth-story-loading" aria-hidden="true">
        <header className="auth-header"><span className="auth-brand-skeleton"><span className="shimmer-block auth-logo-shimmer" /><span className="auth-brand-copy-shimmer"><i className="shimmer-block" /><i className="shimmer-block" /></span></span></header>
        <div className="auth-story-loading-content"><span className="shimmer-block auth-story-kicker-shimmer" /><span className="shimmer-block auth-story-title-shimmer" /><span className="shimmer-block auth-story-copy-shimmer" /><span className="shimmer-block auth-story-copy-shimmer short" /><span className="shimmer-block auth-story-preview-shimmer" /><span className="shimmer-block auth-story-feature-shimmer" /></div>
      </section>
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
    </div>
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

export function WorkspaceContentLoadingSkeleton() {
  return <div className="workspace-content-loading" aria-busy="true" aria-label="Loading research workspace">
    <header className="page-heading loading-heading" aria-hidden="true"><span className="shimmer-block loading-eyebrow-shimmer" /><span className="shimmer-block loading-title-shimmer" /><span className="shimmer-block loading-subtitle-shimmer" /></header>
    <section className="panel loading-panel-shimmer" aria-hidden="true"><span className="shimmer-block loading-section-title-shimmer" /><span className="shimmer-block loading-line-shimmer" /><span className="shimmer-block loading-control-shimmer" /></section>
    <section className="workspace-index-skeleton" aria-hidden="true"><span className="shimmer-block loading-eyebrow-shimmer" /><span className="shimmer-block loading-section-title-shimmer" /><span className="shimmer-block loading-line-shimmer" /><div className="loading-list-shimmer"><span className="shimmer-block loading-row-shimmer" /><span className="shimmer-block loading-row-shimmer" /></div></section>
    <section className="panel loading-panel-shimmer" aria-hidden="true"><span className="shimmer-block loading-section-title-shimmer" /><span className="shimmer-block loading-search-shimmer" /></section>
    <span className="sr-only" role="status">Loading research workspace</span>
  </div>;
}

export function LibraryLoadingSkeleton() {
  return <div className="library-page-skeleton" aria-busy="true" aria-label="Loading document library">
    <header className="page-heading library-heading-skeleton" aria-hidden="true">
      <span className="shimmer-block library-eyebrow-shimmer" />
      <div className="library-title-row-skeleton"><span className="shimmer-block library-title-shimmer" /><span className="shimmer-block library-count-shimmer" /></div>
      <span className="shimmer-block library-subtitle-shimmer" />
    </header>
    <div className="library-search-skeleton" aria-hidden="true"><span className="shimmer-block library-search-label-shimmer" /><span className="shimmer-block library-search-input-shimmer" /></div>
    <section className="month-group-skeleton" aria-hidden="true">
      <div className="month-heading-skeleton"><span className="shimmer-block library-month-title-shimmer" /><span className="shimmer-block library-month-count-shimmer" /></div>
      <div className="document-list library-list-skeleton">{[0, 1, 2].map((row) => <div className="library-row-skeleton" key={row}><span className="shimmer-block library-file-shimmer" /><span className="library-row-copy-skeleton"><span className="shimmer-block library-name-shimmer" /><span className="shimmer-block library-meta-shimmer" /></span><span className="shimmer-block library-action-shimmer" /><span className="shimmer-block library-action-shimmer delete" /></div>)}</div>
    </section>
    <span className="sr-only" role="status">Loading document library</span>
  </div>;
}
