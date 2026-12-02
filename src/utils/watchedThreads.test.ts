import { beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
  getWatchedThreads,
  isWatched,
  toggleWatch,
  unwatchThread,
  useWatchedEntries,
  watchThread,
} from './watchedThreads';

const ids = () => getWatchedThreads().map((e) => e.id);
const useInstance = (url: string) => localStorage.setItem('mastoforum_active_instance', url);

beforeEach(() => localStorage.clear());

describe('watchedThreads', () => {
  it('starts empty', () => {
    expect(getWatchedThreads()).toEqual([]);
  });

  it('puts the newest watch first and stores its title', () => {
    watchThread('a', 'Alpha');
    watchThread('b', 'Beta');
    expect(getWatchedThreads()).toEqual([
      { id: 'b', title: 'Beta' },
      { id: 'a', title: 'Alpha' },
    ]);
  });

  it('keeps the position of a repeat watch and refreshes its title', () => {
    watchThread('a', 'Old');
    watchThread('b', 'Beta');
    watchThread('a', 'New');
    expect(getWatchedThreads()).toEqual([
      { id: 'b', title: 'Beta' },
      { id: 'a', title: 'New' },
    ]);
  });

  it('removes a watched thread', () => {
    watchThread('a');
    watchThread('b');
    unwatchThread('a');
    expect(ids()).toEqual(['b']);
    expect(isWatched('a')).toBe(false);
    expect(isWatched('b')).toBe(true);
  });

  it('toggles and reports the new state', () => {
    expect(toggleWatch('a', 'Alpha')).toBe(true);
    expect(isWatched('a')).toBe(true);
    expect(toggleWatch('a')).toBe(false);
    expect(isWatched('a')).toBe(false);
  });

  it('refuses a new thread at the 50 cap and leaves storage unchanged', () => {
    for (let i = 0; i < 50; i++) expect(watchThread(`t${i}`)).toBe(true);
    const before = localStorage.getItem('watched_threads');
    expect(watchThread('extra')).toBe(false);
    expect(localStorage.getItem('watched_threads')).toBe(before);
    expect(ids()).toHaveLength(50);
    expect(ids()).not.toContain('extra');
  });

  it('still retitles a watched thread at the cap, and takes a new one once one is dropped', () => {
    for (let i = 0; i < 50; i++) watchThread(`t${i}`);
    expect(watchThread('t10', 'Renamed')).toBe(true);
    expect(getWatchedThreads().find((e) => e.id === 't10')?.title).toBe('Renamed');
    unwatchThread('t0');
    expect(watchThread('extra')).toBe(true);
    expect(ids()).toHaveLength(50);
    expect(ids()[0]).toBe('extra');
  });

  it('reports a refused toggle as not watched', () => {
    for (let i = 0; i < 50; i++) watchThread(`t${i}`);
    expect(toggleWatch('extra')).toBe(false);
    expect(isWatched('extra')).toBe(false);
    expect(toggleWatch('t3')).toBe(false);
    expect(isWatched('t3')).toBe(false);
  });

  it('migrates the old string[] format to entries without titles', () => {
    localStorage.setItem('watched_threads', '["a","b"]');
    expect(getWatchedThreads()).toEqual([{ id: 'a' }, { id: 'b' }]);
    // The next write stores the new shape.
    watchThread('c', 'Gamma');
    expect(JSON.parse(localStorage.getItem('watched_threads')!)).toEqual([
      { id: 'c', title: 'Gamma' },
      { id: 'a' },
      { id: 'b' },
    ]);
  });

  it('ignores corrupt storage and bad entries', () => {
    localStorage.setItem('watched_threads', '{"a":1}');
    expect(getWatchedThreads()).toEqual([]);
    localStorage.setItem(
      'watched_threads',
      '["a",3,"",{"id":"b","title":7},{"id":"c","title":"C"},{"x":1},"a"]',
    );
    expect(getWatchedThreads()).toEqual([{ id: 'a' }, { id: 'b' }, { id: 'c', title: 'C' }]);
    localStorage.setItem('watched_threads', 'not json');
    expect(getWatchedThreads()).toEqual([]);
  });
});

describe('per-instance storage', () => {
  it('keeps one list per active instance', () => {
    useInstance('https://a.social');
    watchThread('x', 'On A');
    useInstance('https://b.social');
    expect(getWatchedThreads()).toEqual([]);
    watchThread('y', 'On B');
    expect(ids()).toEqual(['y']);
    useInstance('https://a.social');
    expect(getWatchedThreads()).toEqual([{ id: 'x', title: 'On A' }]);
  });
});

describe('useWatchedEntries', () => {
  it('re-renders when a thread is watched or unwatched', () => {
    const { result } = renderHook(() => useWatchedEntries());
    expect(result.current).toEqual([]);
    act(() => watchThread('a', 'Alpha'));
    expect(result.current).toEqual([{ id: 'a', title: 'Alpha' }]);
    act(() => unwatchThread('a'));
    expect(result.current).toEqual([]);
  });
});
