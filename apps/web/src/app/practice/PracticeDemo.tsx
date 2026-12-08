"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getPracticeQuestions,
  getSampleRetryQuestions,
  hasPracticeResponse,
  SAMPLE_QUESTIONS,
  scoreSamplePractice,
  type PracticeBreakdownMetrics,
  type PracticeQuestion,
  type PracticeResult,
  type PracticeResponse,
  type PracticeSubject,
} from "./practice-model";
import { formatPracticeTime, getRemainingSeconds } from "./practice-timer";
import { SAMPLE_NOTE_MAX_LENGTH } from "../preview-notes";
import { usePreviewSession } from "../preview-session";

type Screen = "setup" | "questions" | "review" | "result";
type Selection = PracticeSubject | "All subjects";

type QuestionPaletteProps = {
  questions: readonly PracticeQuestion[];
  responses: Readonly<Record<string, PracticeResponse>>;
  reviewedQuestionIds: ReadonlySet<string>;
  bookmarkedQuestionIds: ReadonlySet<string>;
  currentQuestionId: string | undefined;
  onSelect: (index: number) => void;
};

const selections: readonly Selection[] = [
  "All subjects",
  "Physics",
  "Chemistry",
  "Biology",
];

function QuestionPalette({
  questions,
  responses,
  reviewedQuestionIds,
  bookmarkedQuestionIds,
  currentQuestionId,
  onSelect,
}: QuestionPaletteProps) {
  return (
    <nav aria-label="Question palette">
      <ol className="question-palette">
        {questions.map((question, index) => {
          const answered = hasPracticeResponse(responses[question.id]);
          const markedForReview = reviewedQuestionIds.has(question.id);
          const bookmarked = bookmarkedQuestionIds.has(question.id);
          const status = [
            answered ? "Answered" : "Not answered",
            ...(markedForReview ? ["Marked for review"] : []),
            ...(bookmarked ? ["Bookmarked"] : []),
          ].join(", ");
          const current = question.id === currentQuestionId;

          return (
            <li key={question.id}>
              <button
                aria-current={current ? "step" : undefined}
                aria-label={`Question ${index + 1}, ${question.subject}, ${status}`}
                className={`question-palette-item${current ? " question-palette-item-current" : ""}${markedForReview ? " question-palette-item-marked" : ""}`}
                onClick={() => onSelect(index)}
                type="button"
              >
                <span>Question {index + 1}</span>
                <span className="question-palette-status">
                  {answered ? "Answered" : "Not answered"}
                </span>
                {markedForReview && (
                  <span className="question-palette-review">For review</span>
                )}
                {bookmarked && (
                  <span className="question-palette-bookmarked">
                    Bookmarked
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function PracticeTimer({ remainingSeconds }: { remainingSeconds: number }) {
  return (
    <p
      aria-label={`Time remaining: ${formatPracticeTime(remainingSeconds)}`}
      className="practice-timer"
      role="timer"
    >
      <span>Time remaining</span>
      <time dateTime={`PT${remainingSeconds}S`}>
        {formatPracticeTime(remainingSeconds)}
      </time>
    </p>
  );
}

function BreakdownMetrics({ breakdown }: { breakdown: PracticeBreakdownMetrics }) {
  return (
    <dl>
      <div><dt>Correct</dt><dd>{breakdown.correctCount}</dd></div>
      <div><dt>Incorrect</dt><dd>{breakdown.incorrectCount}</dd></div>
      <div><dt>Skipped</dt><dd>{breakdown.skippedCount}</dd></div>
      <div>
        <dt>Accuracy of answered</dt>
        <dd>
          {breakdown.accuracyPercent === null
            ? "Not available"
            : `${breakdown.accuracyPercent}%`}
        </dd>
      </div>
    </dl>
  );
}

function SampleNoteEditor({ question }: { question: PracticeQuestion }) {
  const { sampleNotes, setSampleNote, deleteSampleNote } = usePreviewSession();
  const inputId = `sample-note-${question.id}`;
  const note = sampleNotes.get(question.id) ?? "";

  return (
    <div className="sample-note-editor">
      <label htmlFor={inputId}>Your note</label>
      <textarea
        aria-describedby={`${inputId}-limit`}
        aria-label={`Your note: ${question.subject} — ${question.prompt}`}
        id={inputId}
        maxLength={SAMPLE_NOTE_MAX_LENGTH}
        onChange={(event) => setSampleNote(question.id, event.currentTarget.value)}
        rows={3}
        value={note}
      />
      <span className="supporting-note" id={`${inputId}-limit`}>
        {note.length} / {SAMPLE_NOTE_MAX_LENGTH} characters
      </span>
      {sampleNotes.has(question.id) && (
        <button
          aria-label={`Remove note for ${question.subject}: ${question.prompt}`}
          className="text-button"
          onClick={() => deleteSampleNote(question.id)}
          type="button"
        >
          Remove note
        </button>
      )}
    </div>
  );
}

export default function PracticeDemo() {
  const {
    recordSampleAttempt,
    bookmarkedQuestionIds,
    toggleSampleBookmark,
    sampleNotes,
  } = usePreviewSession();
  const [selection, setSelection] = useState<Selection>("All subjects");
  const [screen, setScreen] = useState<Screen>("setup");
  const [questions, setQuestions] = useState<readonly PracticeQuestion[]>([]);
  const [responses, setResponses] = useState<
    Readonly<Record<string, PracticeResponse>>
  >({});
  const [reviewedQuestionIds, setReviewedQuestionIds] = useState<
    ReadonlySet<string>
  >(() => new Set());
  const [currentIndex, setCurrentIndex] = useState(0);
  const [result, setResult] = useState<PracticeResult | null>(null);
  const [deadlineMs, setDeadlineMs] = useState<number | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [autoSubmitted, setAutoSubmitted] = useState(false);
  const submissionStarted = useRef(false);
  const bookmarkedQuestions = SAMPLE_QUESTIONS.filter((question) =>
    bookmarkedQuestionIds.has(question.id),
  );
  const notedQuestions = SAMPLE_QUESTIONS.filter((question) =>
    sampleNotes.has(question.id),
  );

  function startPractice(
    selectedQuestions: readonly PracticeQuestion[] = getPracticeQuestions(selection),
  ) {
    const durationSeconds = selectedQuestions.length * 60;
    setQuestions(selectedQuestions);
    setResponses(
      Object.fromEntries(selectedQuestions.map((question) => [question.id, null])),
    );
    setReviewedQuestionIds(new Set());
    setCurrentIndex(0);
    setResult(null);
    setDeadlineMs(performance.now() + durationSeconds * 1000);
    setRemainingSeconds(durationSeconds);
    setAutoSubmitted(false);
    submissionStarted.current = false;
    setScreen("questions");
  }

  const submitPractice = useCallback((timeExpired = false) => {
    if (submissionStarted.current) return;

    const sampleResult = scoreSamplePractice(questions, responses);
    submissionStarted.current = true;
    recordSampleAttempt({
      questionCount: sampleResult.outcomes.length,
      answeredCount: sampleResult.answeredCount,
      correctCount: sampleResult.correctCount,
    });
    setAutoSubmitted(timeExpired);
    setDeadlineMs(null);
    setRemainingSeconds(null);
    setResult(sampleResult);
    setScreen("result");
  }, [questions, recordSampleAttempt, responses]);

  useEffect(() => {
    if (
      deadlineMs === null ||
      (screen !== "questions" && screen !== "review")
    ) {
      return;
    }

    const deadline = deadlineMs;
    function updateRemainingTime() {
      setRemainingSeconds(getRemainingSeconds(deadline, performance.now()));
    }

    updateRemainingTime();
    const intervalId = window.setInterval(updateRemainingTime, 1000);
    return () => window.clearInterval(intervalId);
  }, [deadlineMs, screen]);

  useEffect(() => {
    if (
      remainingSeconds === 0 &&
      (screen === "questions" || screen === "review")
    ) {
      submitPractice(true);
    }
  }, [remainingSeconds, screen, submitPractice]);

  const currentQuestion = questions[currentIndex];
  const currentAnswer = currentQuestion
    ? (responses[currentQuestion.id] ?? null)
    : null;

  function updateAnswer(optionId: string, checked: boolean) {
    const question = currentQuestion;
    if (!question) return;

    if (question.type !== "multi-correct") {
      setResponses((previous) => ({
        ...previous,
        [question.id]: checked ? optionId : null,
      }));
      return;
    }

    setResponses((previous) => {
      const currentResponse = previous[question.id];
      const selectedIds = Array.isArray(currentResponse)
        ? currentResponse
        : [];
      const nextSelectedIds = checked
        ? selectedIds.includes(optionId)
          ? selectedIds
          : [...selectedIds, optionId]
        : selectedIds.filter((selectedId) => selectedId !== optionId);

      return {
        ...previous,
        [question.id]: nextSelectedIds.length ? nextSelectedIds : null,
      };
    });
  }

  function updateNumericAnswer(value: string) {
    const question = currentQuestion;
    if (!question || question.type !== "numerical") return;

    setResponses((previous) => ({
      ...previous,
      [question.id]: value === "" ? null : value,
    }));
  }

  if (screen === "setup") {
    return (
      <div className="page-stack page-narrow">
        <section aria-labelledby="practice-title" className="page-intro">
          <p className="eyebrow">LOCAL SAMPLE · NOT AN EXAM</p>
          <h1 id="practice-title">Try a short practice set</h1>
          <p className="lead">
            Choose a subject and answer a few project-created examples. This
            preview does not use real NEET questions, connect to an account, or
            save your answers.
          </p>
        </section>

        <section aria-labelledby="subject-title" className="practice-panel">
          <h2 id="subject-title">Choose a sample set</h2>
          <div aria-label="Sample subject" className="choice-grid" role="group">
            {selections.map((item) => {
              const count = getPracticeQuestions(item).length;
              return (
                <button
                  aria-pressed={selection === item}
                  className={`choice-card${selection === item ? " choice-card-selected" : ""}`}
                  key={item}
                  onClick={() => setSelection(item)}
                  type="button"
                >
                  <span>{item}</span>
                  <span className="choice-count">
                    {count} {count === 1 ? "question" : "questions"}
                  </span>
                </button>
              );
            })}
          </div>
          <button
            className="button button-primary"
            onClick={() => startPractice()}
            type="button"
          >
            Start sample
          </button>
          <p className="supporting-note">
            Answers are held in page memory only. Refreshing or leaving may
            clear them.
          </p>
        </section>

        <section aria-labelledby="bookmarks-title" className="practice-panel">
          <h2 id="bookmarks-title">Saved sample questions</h2>
          {bookmarkedQuestions.length === 0 ? (
            <p className="supporting-note">
              No bookmarks yet. Save a sample question during practice to
              revisit it in this app session.
            </p>
          ) : (
            <>
              <p className="supporting-note">
                These synthetic bookmarks last until this app session ends or
                the page is refreshed.
              </p>
              <ol className="bookmark-list">
                {bookmarkedQuestions.map((question) => (
                  <li className="bookmark-list-item" key={question.id}>
                    <div>
                      <p className="bookmark-subject">{question.subject}</p>
                      <p>{question.prompt}</p>
                    </div>
                    <div className="bookmark-actions">
                      <button
                        className="button button-primary"
                        onClick={() => startPractice([question])}
                        type="button"
                      >
                        Practice {question.subject} sample
                      </button>
                      <button
                        aria-label={`Remove ${question.subject} bookmark`}
                        className="button button-secondary"
                        onClick={() => toggleSampleBookmark(question.id)}
                        type="button"
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>

        <section aria-labelledby="sample-notes-title" className="practice-panel">
          <h2 id="sample-notes-title">Sample notes in this tab</h2>
          <p className="supporting-note">
            Notes update as you type and remain only in this app session.
            Refreshing or closing the page clears them. An empty note stays
            listed until removed.
          </p>
          {notedQuestions.length === 0 ? (
            <p className="supporting-note">
              No notes yet. Add one to a sample question after submitting.
            </p>
          ) : (
            <ol className="sample-notes-list">
              {notedQuestions.map((question) => (
                <li className="sample-notes-item" key={question.id}>
                  <h3>{question.subject} · {question.topic}</h3>
                  <p>{question.prompt}</p>
                  {question.type === "assertion-reason" && (
                    <p>Assertion: {question.assertion}</p>
                  )}
                  <SampleNoteEditor question={question} />
                  <button
                    className="button button-secondary"
                    onClick={() => startPractice([question])}
                    type="button"
                  >
                    Practice this sample
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>

        <Link className="text-link" href="/">
          Back to overview
        </Link>
      </div>
    );
  }

  if (screen === "questions" && currentQuestion) {
    return (
      <div className="page-stack page-narrow">
        <section aria-labelledby="question-title" className="page-intro">
          <p className="eyebrow">SYNTHETIC SAMPLE · UNOFFICIAL</p>
          <h1 id="question-title">Question {currentIndex + 1}</h1>
          <p className="lead">
            {currentQuestion.subject} · {currentIndex + 1} of {questions.length}
          </p>
          <progress
            aria-label="Practice progress"
            className="practice-progress"
            max={questions.length}
            value={currentIndex + 1}
          />
          {remainingSeconds !== null && (
            <PracticeTimer remainingSeconds={remainingSeconds} />
          )}
        </section>

        <section className="practice-panel">
          <QuestionPalette
            currentQuestionId={currentQuestion.id}
            onSelect={setCurrentIndex}
            questions={questions}
            responses={responses}
            reviewedQuestionIds={reviewedQuestionIds}
            bookmarkedQuestionIds={bookmarkedQuestionIds}
          />
          <fieldset className="question-fieldset">
            <legend>
              {currentQuestion.prompt}
              {currentQuestion.type === "multi-correct" && (
                <span className="question-instruction">
                  Select all that apply. This preview requires an exact match;
                  there is no partial credit.
                </span>
              )}
            </legend>
            {currentQuestion.type === "assertion-reason" && (
              <div className="assertion-reason-content">
                <p>
                  <strong>Assertion:</strong> {currentQuestion.assertion}
                </p>
                <p>
                  <strong>Reason:</strong> {currentQuestion.reason}
                </p>
              </div>
            )}
            {currentQuestion.type === "numerical" ? (
              <>
                <label className="numeric-answer">
                  <span>Your answer</span>
                  <span className="numeric-answer-control">
                    <input
                      aria-label={`Your answer in ${currentQuestion.unit}`}
                      inputMode="decimal"
                      name={currentQuestion.id}
                      onChange={(event) =>
                        updateNumericAnswer(event.currentTarget.value)
                      }
                      step="any"
                      type="number"
                      value={
                        typeof currentAnswer === "string" ? currentAnswer : ""
                      }
                    />
                    <span aria-hidden="true" className="numeric-answer-unit">
                      {currentQuestion.unit}
                    </span>
                  </span>
                </label>
                <p className="supporting-note">
                  Enter a number only. This preview uses exact numeric matching
                  with no tolerance.
                </p>
              </>
            ) : (
              <div className="answer-list">
                {currentQuestion.options.map((option) => {
                  const checked =
                    currentQuestion.type !== "multi-correct"
                      ? currentAnswer === option.id
                      : Array.isArray(currentAnswer) &&
                        currentAnswer.includes(option.id);
                  return (
                    <label
                      className={`answer-option${checked ? " answer-option-selected" : ""}`}
                      key={option.id}
                    >
                      <input
                        checked={checked}
                        name={currentQuestion.id}
                        onChange={(event) =>
                          updateAnswer(option.id, event.currentTarget.checked)
                        }
                        type={
                          currentQuestion.type === "multi-correct"
                            ? "checkbox"
                            : "radio"
                        }
                        value={option.id}
                      />
                      <span>{option.text}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </fieldset>

          <div className="practice-controls">
            <button
              aria-pressed={reviewedQuestionIds.has(currentQuestion.id)}
              className="button button-secondary"
              onClick={() =>
                setReviewedQuestionIds((previous) => {
                  const next = new Set(previous);
                  if (next.has(currentQuestion.id)) {
                    next.delete(currentQuestion.id);
                  } else {
                    next.add(currentQuestion.id);
                  }
                  return next;
                })
              }
              type="button"
            >
              {reviewedQuestionIds.has(currentQuestion.id)
                ? "Remove review mark"
                : "Mark for review"}
            </button>
            <button
              aria-pressed={bookmarkedQuestionIds.has(currentQuestion.id)}
              className="button button-secondary"
              onClick={() => toggleSampleBookmark(currentQuestion.id)}
              type="button"
            >
              {bookmarkedQuestionIds.has(currentQuestion.id)
                ? "Remove bookmark"
                : "Bookmark for later"}
            </button>
          </div>

          <div className="practice-controls">
            <button
              className="button button-secondary"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((index) => index - 1)}
              type="button"
            >
              Previous
            </button>
            {currentIndex < questions.length - 1 ? (
              <button
                className="button button-primary"
                onClick={() => setCurrentIndex((index) => index + 1)}
                type="button"
              >
                Next
              </button>
            ) : (
              <button
                className="button button-primary"
                onClick={() => setScreen("review")}
                type="button"
              >
                Review answers
              </button>
            )}
          </div>
          <button
            className="text-button"
            onClick={() => setScreen("review")}
            type="button"
          >
            Review and submit
          </button>
        </section>
      </div>
    );
  }

  if (screen === "review") {
    const answeredCount = questions.filter((question) =>
      hasPracticeResponse(responses[question.id]),
    ).length;
    return (
      <div className="page-stack page-narrow">
        <section aria-labelledby="review-title" className="page-intro">
          <p className="eyebrow">SYNTHETIC SAMPLE · UNOFFICIAL</p>
          <h1 id="review-title">Review your answers</h1>
          {remainingSeconds !== null && (
            <PracticeTimer remainingSeconds={remainingSeconds} />
          )}
          <p className="lead">
            {answeredCount} of {questions.length} answered;{" "}
            {reviewedQuestionIds.size} marked for review. You can return to any
            question before submitting.
          </p>
        </section>
        <section aria-label="Question review" className="practice-panel">
          <QuestionPalette
            currentQuestionId={questions[currentIndex]?.id}
            onSelect={(index) => {
              setCurrentIndex(index);
              setScreen("questions");
            }}
            questions={questions}
            responses={responses}
            reviewedQuestionIds={reviewedQuestionIds}
            bookmarkedQuestionIds={bookmarkedQuestionIds}
          />
          <ol className="review-list">
            {questions.map((question, index) => {
              const answered = hasPracticeResponse(responses[question.id]);
              const markedForReview = reviewedQuestionIds.has(question.id);
              const bookmarked = bookmarkedQuestionIds.has(question.id);
              return (
                <li key={question.id}>
                  <button
                    className="review-item"
                    onClick={() => {
                      setCurrentIndex(index);
                      setScreen("questions");
                    }}
                    type="button"
                  >
                    <span>
                      Question {index + 1} · {question.subject}
                    </span>
                    <span className="review-status">
                      {answered ? "Answered" : "Not answered"}
                      {markedForReview ? " · Marked for review" : ""}
                      {bookmarked ? " · Bookmarked" : ""}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="practice-controls">
            <button
              className="button button-secondary"
              onClick={() => {
                setCurrentIndex(0);
                setScreen("questions");
              }}
              type="button"
            >
              Return to questions
            </button>
            <button
              className="button button-primary"
              onClick={() => submitPractice()}
              type="button"
            >
              Submit sample
            </button>
          </div>
          <p className="supporting-note">
            This score is an unofficial local preview; it is not saved or sent
            to a server.
          </p>
        </section>
      </div>
    );
  }

  if (screen === "result" && result) {
    const retry = getSampleRetryQuestions(questions, result);
    return (
      <div className="page-stack page-narrow">
        <section aria-labelledby="result-title" className="page-intro">
          <p className="eyebrow">UNOFFICIAL LOCAL RESULT</p>
          <h1 id="result-title">Sample complete</h1>
          <p className="lead">
            {autoSubmitted
              ? "Time expired, so the sample was submitted automatically. Unanswered questions count as skipped. "
              : ""}
            This synthetic result stays in the current app session only and is
            not sent to a server.
          </p>
        </section>
        <section aria-label="Sample score" className="result-grid">
          <article className="metric-card">
            <p className="metric-label">Correct</p>
            <p className="metric-value">
              {result.correctCount} / {questions.length}
            </p>
          </article>
          <article className="metric-card">
            <p className="metric-label">Accuracy of answered</p>
            <p className="metric-value">
              {result.accuracyPercent === null
                ? "Not available"
                : `${result.accuracyPercent}%`}
            </p>
          </article>
          <article className="metric-card">
            <p className="metric-label">Skipped</p>
            <p className="metric-value">{result.skippedCount}</p>
          </article>
        </section>
        <section aria-labelledby="retry-title" className="practice-panel">
          <h2 id="retry-title">Practise again</h2>
          <p className="supporting-note">
            Each retry is a fresh timed local sample; previous answers are not
            carried over and this result is replaced. Incorrect and skipped
            questions are kept separate.
          </p>
          <div className="practice-controls">
            <button
              className="button button-secondary"
              disabled={retry.incorrect.length === 0}
              onClick={() => startPractice(retry.incorrect)}
              type="button"
            >
              Retry incorrect ({retry.incorrect.length})
            </button>
            <button
              className="button button-secondary"
              disabled={retry.skipped.length === 0}
              onClick={() => startPractice(retry.skipped)}
              type="button"
            >
              Retry skipped ({retry.skipped.length})
            </button>
          </div>
        </section>
        <section aria-labelledby="subject-breakdown-title" className="practice-panel">
          <h2 id="subject-breakdown-title">This sample by subject</h2>
          <p className="supporting-note">
            Unofficial results for this sample only. Accuracy uses answered
            questions; skipped questions are excluded.
          </p>
          <ul className="subject-breakdown-list">
            {result.subjectBreakdown.map((breakdown) => (
              <li className="subject-breakdown-card" key={breakdown.subject}>
                <h3>{breakdown.subject}</h3>
                <BreakdownMetrics breakdown={breakdown} />
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="topic-breakdown-title" className="practice-panel">
          <h2 id="topic-breakdown-title">This sample by topic</h2>
          <p className="supporting-note">
            These small synthetic samples are not a measure of mastery.
            Accuracy excludes skipped questions and is unavailable when none
            were answered.
          </p>
          <ul className="subject-breakdown-list">
            {result.topicBreakdown.map((breakdown) => (
              <li
                className="subject-breakdown-card"
                key={`${breakdown.subject}:${breakdown.topic}`}
              >
                <h3>{breakdown.subject} · {breakdown.topic}</h3>
                <BreakdownMetrics breakdown={breakdown} />
              </li>
            ))}
          </ul>
        </section>
        <section aria-label="Answer review" className="practice-panel">
          <p className="supporting-note">
            Notes update as you type and stay in this app session only. They
            are cleared on refresh and are not sent to a server.
          </p>
          <ol className="result-list">
            {questions.map((question, index) => {
              const outcome = result.outcomes[index];
              const selectedOptions =
                question.type === "numerical"
                  ? []
                  : question.options.filter((option) =>
                      outcome.selectedOptionIds.includes(option.id),
                    );
              const correctOptions =
                question.type === "numerical"
                  ? []
                  : question.options.filter((option) =>
                      outcome.answerIds.includes(option.id),
                    );
              return (
                <li className="result-item" key={question.id}>
                  <h2>
                    Question {index + 1} · {question.subject}
                  </h2>
                  <p>{question.prompt}</p>
                  {question.type === "assertion-reason" && (
                    <div className="assertion-reason-content">
                      <p>
                        <strong>Assertion:</strong> {question.assertion}
                      </p>
                      <p>
                        <strong>Reason:</strong> {question.reason}
                      </p>
                    </div>
                  )}
                  <p className={outcome.correct ? "result-correct" : "result-muted"}>
                    {outcome.correct
                      ? "Correct"
                      : question.type === "numerical"
                        ? outcome.numericResponse === null
                          ? "Skipped"
                          : `Your answer: ${outcome.numericResponse} ${question.unit}`
                      : selectedOptions.length > 0
                        ? `Your answer: ${selectedOptions.map((option) => option.text).join(", ")}`
                        : "Skipped"}
                  </p>
                  <p className="result-correct">
                    Sample answer:{" "}
                    {question.type === "numerical"
                      ? `${question.answerValue} ${question.unit}`
                      : correctOptions.map((option) => option.text).join(", ")}
                  </p>
                  <p><strong>Sample explanation:</strong> {question.explanation}</p>
                  <SampleNoteEditor question={question} />
                </li>
              );
            })}
          </ol>
          <button
            className="button button-primary"
            onClick={() => {
              setScreen("setup");
              setResponses({});
              setQuestions([]);
              setReviewedQuestionIds(new Set());
              setDeadlineMs(null);
              setRemainingSeconds(null);
              setAutoSubmitted(false);
              setResult(null);
            }}
            type="button"
          >
            Try another sample
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="page-stack page-narrow">
      <section aria-labelledby="empty-practice-title" className="page-intro">
        <h1 id="empty-practice-title">No sample questions available</h1>
        <p className="lead">
          {SAMPLE_QUESTIONS.length
            ? "Return to the setup screen to start again."
            : "No synthetic examples are configured."}
        </p>
        <button
          className="button button-primary"
          onClick={() => setScreen("setup")}
          type="button"
        >
          Return to setup
        </button>
      </section>
    </div>
  );
}
