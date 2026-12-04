import type { QuestKind } from './models';

export type CompletionType = 'instant' | 'duration' | 'distance';

// An estimate in `minutes` alone does not make an event or micro action timed.
// Explicit duration wording in the mission itself does.
export function deriveCompletionType(kind: QuestKind, title: string, detail: string): CompletionType {
  if (kind === 'health') return 'distance';
  if (kind === 'start2') return 'duration';
  if (/[0-9０-９]+(?:\.[0-9]+)?\s*(?:分間?|時間|minutes?|mins?|hours?)/i.test(title)
    || detail.includes('タイマーで集中セッションを記録する')) return 'duration';
  return 'instant';
}
