"use client";

import { usePreviewSession } from "./preview-session";

export default function WorkspaceMetrics() {
  const { summary } = usePreviewSession();
  const accuracy =
    summary.accuracyPercent === null
      ? "—"
      : `${summary.accuracyPercent}%`;

  return (
    <div aria-label="Sample practice summary" className="metric-grid">
      <article className="metric-card">
        <p className="metric-label">Sample attempts completed</p>
        <p className="metric-value">{summary.attemptsCompleted}</p>
        <p className="metric-caption">In this app session only.</p>
      </article>
      <article className="metric-card">
        <p className="metric-label">Questions answered</p>
        <p className="metric-value">{summary.questionsAnswered}</p>
        <p className="metric-caption">Across submitted sample attempts.</p>
      </article>
      <article className="metric-card">
        <p className="metric-label">Sample accuracy</p>
        <p className="metric-value">{accuracy}</p>
        <p className="metric-caption">
          {summary.accuracyPercent === null
            ? "Submit a sample with an answer to see accuracy."
            : `${summary.correctAnswers} correct across answered examples.`}
        </p>
      </article>
    </div>
  );
}
