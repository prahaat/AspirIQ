import Link from "next/link";

export const metadata = {
  title: "Preview status",
};

export default function PreviewPage() {
  return (
    <div className="page-stack page-narrow">
      <section aria-labelledby="preview-title" className="page-intro">
        <p className="eyebrow">PREVIEW STATUS</p>
        <h1 id="preview-title">What you can use today</h1>
        <p className="lead">
          This web experience is a navigation and design foundation. It is not
          connected to an account or test service.
        </p>
      </section>

      <section aria-label="Available and planned features" className="feature-grid">
        <article className="feature-card">
          <span className="availability availability-available">
            <span aria-hidden="true" className="availability-dot" />
            Available as a local web preview
          </span>
          <h2>Single-choice sample practice</h2>
          <p>
            Try a short set of project-created synthetic examples in your
            browser. You can choose a subject, review answers, and see an
            unofficial result. Nothing is saved or sent to a server.
          </p>
          <Link className="text-link" href="/practice">
            Start sample practice
          </Link>
        </article>
        <article className="feature-card">
          <span className="availability availability-planned">
            <span aria-hidden="true" className="availability-dot" />
            Not enabled
          </span>
          <h2>Accounts and official exam tests</h2>
          <p>
            Account registration, reviewed NEET content, server-managed tests
            and results, saved attempts, and admin tools are not available.
          </p>
        </article>
      </section>

      <aside aria-labelledby="privacy-title" className="notice">
        <h2 id="privacy-title">Preview and privacy</h2>
        <p>
          The sample practice does not ask for or store student information.
          Do not enter real learner data into development or preview
          environments.
        </p>
      </aside>

      <Link className="text-link" href="/">
        Back to overview
      </Link>
    </div>
  );
}
