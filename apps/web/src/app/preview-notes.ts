export const SAMPLE_NOTE_MAX_LENGTH = 1000;

export function updateSampleNote(
  notes: ReadonlyMap<string, string>,
  questionId: string,
  text: string,
): ReadonlyMap<string, string> {
  if (!questionId.trim() || text.length > SAMPLE_NOTE_MAX_LENGTH) {
    throw new Error("Invalid sample note");
  }

  const next = new Map(notes);
  next.set(questionId, text);
  return next;
}

export function removeSampleNote(
  notes: ReadonlyMap<string, string>,
  questionId: string,
): ReadonlyMap<string, string> {
  if (!questionId.trim()) {
    throw new Error("Invalid sample note");
  }

  const next = new Map(notes);
  next.delete(questionId);
  return next;
}
