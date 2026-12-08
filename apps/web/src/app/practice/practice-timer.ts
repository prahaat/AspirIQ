export function getRemainingSeconds(deadlineMs: number, nowMs: number): number {
  if (!Number.isFinite(deadlineMs) || !Number.isFinite(nowMs)) {
    throw new Error("Timer timestamps must be finite numbers");
  }

  return Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000));
}

export function formatPracticeTime(remainingSeconds: number): string {
  if (!Number.isSafeInteger(remainingSeconds) || remainingSeconds < 0) {
    throw new Error("Remaining time must be a non-negative integer");
  }

  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = String(remainingSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}
