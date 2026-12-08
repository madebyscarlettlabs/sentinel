// Shared centered card layout with the Sentinel brand mark.
export default function Shell({ title, subtitle, children, footer }) {
  return (
    <main className="auth-page">
      <div className="grid-bg" aria-hidden="true" />
      <section className="card auth-card">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-name">SENTINEL</span>
        </div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
        {children}
        {footer && <div className="auth-footer">{footer}</div>}
      </section>
    </main>
  );
}
