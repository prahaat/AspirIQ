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
}

const PreviewSessionContext = createContext<PreviewSession | null>(null);

export function PreviewSessionProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [attempts, setAttempts] = useState<SampleAttemptSummary[]>([]);
  const recordSampleAttempt = useCallback((attempt: SampleAttemptSummary) => {
    setAttempts((current) => [...current, attempt]);
  }, []);
  const summary = useMemo(() => summarizeSampleAttempts(attempts), [attempts]);
  const value = useMemo(
    () => ({ summary, recordSampleAttempt }),
    [recordSampleAttempt, summary],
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
