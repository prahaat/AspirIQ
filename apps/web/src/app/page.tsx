import Link from "next/link";

const overview = [
  {
    label: "Attempts completed",
    value: "Not connected",
    caption: "Web attempt history is not available yet.",
  },
  {
    label: "Questions answered",
    value: "Not connected",
    caption: "No web question history is stored.",
  },
  {
    label: "Accuracy",
    value: "Not connected",
    caption: "Scores will appear when account data is supported.",
  },
];

export default function Home() {
  return (
    <div className="page-stack">
      <section aria-labelledby="welcome-title" className="hero">
        <div className="hero-copy">
          <p className="eyebrow">STUDENT WORKSPACE - WEB PREVIEW</p>
          <h1 id="welcome-title">
            A focused place for your NEET preparation.
          </h1>
          <p className="lead">
            AspirIQ is being built to bring practice, review, and progress into
            one clear workspace. This preview lays the foundation for the web
            experience.
          </p>
          <Link className="button button-primary" href="/preview">
            See what is available
          </Link>
          <p className="supporting-note">
            Sign-in and web test-taking are not connected in this preview.
          </p>
        </div>
        <aside aria-label="Workspace status" className="hero-card">
          <span className="availability availability-planned">
            <span aria-hidden="true" className="availability-dot" />
            Foundation preview
          </span>
          <h2>Built around your preparation</h2>
          <p>
            The web shell is ready for future student flows. It does not
            request personal information or save learning activity.
          </p>
          <ul className="feature-list">
            <li>Responsive page layout</li>
            <li>Light and dark system themes</li>
            <li>Clear feature availability states</li>
          </ul>
        </aside>
      </section>

      <section aria-labelledby="overview-title" className="section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">YOUR OVERVIEW</p>
            <h2 id="overview-title">Study snapshot</h2>
          </div>
          <p>Web account data is not connected.</p>
        </div>
        <div className="metric-grid">
          {overview.map((item) => (
            <article className="metric-card" key={item.label}>
              <p className="metric-label">{item.label}</p>
              <p className="metric-value">{item.value}</p>
              <p className="metric-caption">{item.caption}</p>
            </article>
          ))}
        </div>
      </section>

      <section aria-label="Feature availability" className="feature-grid">
        <article className="feature-card">
          <span className="availability availability-available">
            <span aria-hidden="true" className="availability-dot" />
            Separate mobile preview
          </span>
          <h2>Offline sample practice</h2>
          <p>
            A limited opt-in practice preview is available in the mobile app.
            Its sample questions and scores are unofficial.
          </p>
          <Link className="text-link" href="/preview">
            Read the preview details
          </Link>
        </article>
        <article className="feature-card">
          <span className="availability availability-planned">
            <span aria-hidden="true" className="availability-dot" />
            Not available on web
          </span>
          <h2>Accounts and server tests</h2>
          <p>
            Registration, synchronized progress, real exam content, and
            server-managed tests are not enabled.
          </p>
        </article>
      </section>
    </div>
  );
}
