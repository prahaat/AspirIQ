"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  summarizeSampleAttempts,
  type SampleAttemptSummary,
  type SampleDashboardSummary,
} from "./preview-summary";

interface PreviewSession {
  summary: SampleDashboardSummary;
  recordSampleAttempt: (attempt: SampleAttemptSummary) => void;
  bookmarkedQuestionIds: ReadonlySet<string>;
  toggleSampleBookmark: (questionId: string) => void;
}

const PreviewSessionContext = createContext<PreviewSession | null>(null);

export function PreviewSessionProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [attempts, setAttempts] = useState<SampleAttemptSummary[]>([]);
  const [bookmarkedQuestionIds, setBookmarkedQuestionIds] = useState<
    ReadonlySet<string>
  >(() => new Set());
  const recordSampleAttempt = useCallback((attempt: SampleAttemptSummary) => {
    setAttempts((current) => [...current, attempt]);
  }, []);
  const toggleSampleBookmark = useCallback((questionId: string) => {
    setBookmarkedQuestionIds((current) => {
      const next = new Set(current);
      if (next.has(questionId)) {
        next.delete(questionId);
      } else {
        next.add(questionId);
      }
      return next;
    });
  }, []);
  const summary = useMemo(() => summarizeSampleAttempts(attempts), [attempts]);
  const value = useMemo(
    () => ({
      summary,
      recordSampleAttempt,
      bookmarkedQuestionIds,
      toggleSampleBookmark,
    }),
    [bookmarkedQuestionIds, recordSampleAttempt, summary, toggleSampleBookmark],
  );

  return (
    <PreviewSessionContext.Provider value={value}>
      {children}
    </PreviewSessionContext.Provider>
  );
}

export function usePreviewSession(): PreviewSession {
  const session = useContext(PreviewSessionContext);
  if (!session) {
    throw new Error("Preview session provider is missing");
  }
  return session;
}
