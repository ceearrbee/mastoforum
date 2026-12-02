import type { WritingMode } from '../components/TabletopToolbar';
import { STORAGE_KEYS } from './storage';

const PREFIX = STORAGE_KEYS.draftPrefix;
/** Drafts kept in storage; the oldest go first. */
export const DRAFT_LIMIT = 50;

export interface Draft {
  content: string;
  spoilerText: string;
  /** Prose/Table choice for this thread, when the tabletop tools are enabled. */
  mode: WritingMode;
  updatedAt: number;
}

/** Draft key for a new topic on a board, kept apart from thread ids. */
export function newTopicDraftKey(tag: string): string {
  return `new-topic:${tag.toLowerCase()}`;
}

/** Draft key for a quote post, kept apart from the board's own topic draft. */
export function quoteDraftKey(tag: string, quotedId: string): string {
  return `${newTopicDraftKey(tag)}:quote:${quotedId}`;
}

function key(threadId: string): string {
  return `${PREFIX}${threadId}`;
}

export function getDraft(threadId: string): Draft | null {
  try {
    const raw = localStorage.getItem(key(threadId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Draft>;
    if (typeof parsed.content !== 'string') return null;
    return {
      content: parsed.content,
      spoilerText: typeof parsed.spoilerText === 'string' ? parsed.spoilerText : '',
      mode: parsed.mode === 'table' ? 'table' : 'prose',
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

/** Removes the oldest drafts beyond DRAFT_LIMIT; `keep` (the one just saved) is never removed. */
function pruneDrafts(keep: string): void {
  const names: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const name = localStorage.key(i);
    if (name?.startsWith(PREFIX)) names.push(name);
  }
  // Counting first keeps the common case (under the cap) free of JSON parsing.
  if (names.length <= DRAFT_LIMIT) return;
  names
    .filter((name) => name !== keep)
    .map((name) => ({ name, updatedAt: draftTime(name) }))
    .sort((a, b) => a.updatedAt - b.updatedAt)
    .slice(0, names.length - DRAFT_LIMIT)
    .forEach((d) => localStorage.removeItem(d.name));
}

/** When a stored draft was saved; 0 for a corrupt one, so it is pruned first. */
function draftTime(name: string): number {
  try {
    const parsed = JSON.parse(localStorage.getItem(name) ?? '') as { updatedAt?: unknown };
    return typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0;
  } catch {
    return 0;
  }
}

export function saveDraft(
  threadId: string,
  draft: { content: string; spoilerText: string; mode?: WritingMode },
): void {
  try {
    const mode = draft.mode ?? 'prose';
    if (!draft.content.trim() && !draft.spoilerText.trim() && mode === 'prose') {
      clearDraft(threadId);
      return;
    }
    const payload: Draft = { ...draft, mode, updatedAt: Date.now() };
    localStorage.setItem(key(threadId), JSON.stringify(payload));
    pruneDrafts(key(threadId));
  } catch {
    /* localStorage may be unavailable */
  }
}

export function clearDraft(threadId: string): void {
  try {
    localStorage.removeItem(key(threadId));
  } catch {
    /* localStorage may be unavailable */
  }
}
