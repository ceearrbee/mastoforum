import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearDraft, DRAFT_LIMIT, getDraft, saveDraft } from './drafts';

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe('drafts', () => {
  it('round-trips a saved draft', () => {
    saveDraft('t1', { content: 'hello', spoilerText: 'cw' });
    expect(getDraft('t1')).toMatchObject({ content: 'hello', spoilerText: 'cw' });
  });

  it('returns null when nothing is stored', () => {
    expect(getDraft('missing')).toBeNull();
  });

  it('clears the draft when both content and spoiler are blank', () => {
    saveDraft('t1', { content: 'hi', spoilerText: '' });
    saveDraft('t1', { content: '   ', spoilerText: '   ' });
    expect(getDraft('t1')).toBeNull();
  });

  it('persists a spoiler-only draft', () => {
    saveDraft('t1', { content: '', spoilerText: 'just a content warning' });
    expect(getDraft('t1')?.spoilerText).toBe('just a content warning');
  });

  it('returns null for malformed stored JSON', () => {
    localStorage.setItem('mastoforum_draft:t1', 'not json');
    expect(getDraft('t1')).toBeNull();
  });

  it('clearDraft removes a saved draft', () => {
    saveDraft('t1', { content: 'hi', spoilerText: '' });
    clearDraft('t1');
    expect(getDraft('t1')).toBeNull();
  });
});

describe('draft cap', () => {
  const draftKeys = () =>
    Object.keys(localStorage).filter((k) => k.startsWith('mastoforum_draft:'));

  it('keeps the newest 50 and drops the oldest', () => {
    vi.useFakeTimers();
    for (let i = 0; i < DRAFT_LIMIT + 5; i++) {
      vi.setSystemTime(1_000 + i);
      saveDraft(`t${i}`, { content: `draft ${i}`, spoilerText: '' });
    }
    expect(draftKeys()).toHaveLength(DRAFT_LIMIT);
    for (let i = 0; i < 5; i++) expect(getDraft(`t${i}`)).toBeNull();
    expect(getDraft('t5')).not.toBeNull();
    expect(getDraft(`t${DRAFT_LIMIT + 4}`)).not.toBeNull();
  });

  it('never drops the draft just saved, even when older ones share its timestamp', () => {
    vi.useFakeTimers();
    vi.setSystemTime(5_000);
    for (let i = 0; i < DRAFT_LIMIT + 3; i++) saveDraft(`t${i}`, { content: 'x', spoilerText: '' });
    expect(getDraft(`t${DRAFT_LIMIT + 2}`)).not.toBeNull();
    expect(draftKeys()).toHaveLength(DRAFT_LIMIT);
  });

  it('drops corrupt drafts first and leaves unrelated keys alone', () => {
    localStorage.setItem('unrelated', 'keep');
    localStorage.setItem('mastoforum_draft:broken', 'not json');
    for (let i = 0; i < DRAFT_LIMIT; i++) saveDraft(`t${i}`, { content: 'x', spoilerText: '' });
    expect(localStorage.getItem('mastoforum_draft:broken')).toBeNull();
    expect(draftKeys()).toHaveLength(DRAFT_LIMIT);
    expect(localStorage.getItem('unrelated')).toBe('keep');
  });
});
