import { useSyncExternalStore } from 'react';
import { WATCHED_THREADS_LIMIT } from '../config';
import { activeInstanceUrl } from './auth';
import { STORAGE_KEYS } from './storage';

/** A watched thread: its root status id and the title seen when it was watched. */
export interface WatchedEntry {
  id: string;
  title?: string;
}

const STORAGE_KEY = STORAGE_KEYS.watchedThreads;
const EVENT_NAME = 'mastoforum:watched-threads-changed';

/** One list per instance: status ids are only meaningful on the server that issued them. */
function storageKey(): string {
  const instance = activeInstanceUrl();
  return instance ? `${STORAGE_KEY}:${instance}` : STORAGE_KEY;
}

/** Reads entries, and the older `string[]` of bare ids. */
function parse(raw: unknown): WatchedEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const entries: WatchedEntry[] = [];
  for (const item of raw) {
    const id = typeof item === 'string' ? item : (item as { id?: unknown } | null)?.id;
    if (typeof id !== 'string' || id === '' || seen.has(id)) continue;
    seen.add(id);
    const title = (item as { title?: unknown } | null)?.title;
    entries.push(typeof title === 'string' ? { id, title } : { id });
  }
  return entries;
}

/** Watched threads, newest watch first. */
export function getWatchedThreads(): WatchedEntry[] {
  try {
    const raw = localStorage.getItem(storageKey());
    return raw ? parse(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

function save(entries: WatchedEntry[]): void {
  try {
    localStorage.setItem(storageKey(), JSON.stringify(entries));
    window.dispatchEvent(new Event(EVENT_NAME));
  } catch {
    /* localStorage may be unavailable (private mode, disabled). */
  }
}

export function isWatched(id: string): boolean {
  return getWatchedThreads().some((e) => e.id === id);
}

/**
 * Watch a thread; a repeat keeps its place and takes the newer title.
 * Returns false, with storage untouched, when the list is full and the thread is new.
 */
export function watchThread(id: string, title?: string): boolean {
  const entries = getWatchedThreads();
  const existing = entries.findIndex((e) => e.id === id);
  if (existing === -1) {
    if (entries.length >= WATCHED_THREADS_LIMIT) return false;
    save([title === undefined ? { id } : { id, title }, ...entries]);
  } else if (title !== undefined && entries[existing].title !== title) {
    entries[existing] = { id, title };
    save(entries);
  }
  return true;
}

export function unwatchThread(id: string): void {
  save(getWatchedThreads().filter((e) => e.id !== id));
}

/** Flips the watch state and returns whether the thread is now watched (false when the list is full). */
export function toggleWatch(id: string, title?: string): boolean {
  if (isWatched(id)) {
    unwatchThread(id);
    return false;
  }
  return watchThread(id, title);
}

function subscribe(callback: () => void): () => void {
  window.addEventListener(EVENT_NAME, callback);
  const storageHandler = (e: StorageEvent) => {
    if (e.key === storageKey()) callback();
  };
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(EVENT_NAME, callback);
    window.removeEventListener('storage', storageHandler);
  };
}

let cachedSnapshot: WatchedEntry[] = getWatchedThreads();
let cachedSerialised = JSON.stringify(cachedSnapshot);

function getSnapshot(): WatchedEntry[] {
  const next = getWatchedThreads();
  const serialised = JSON.stringify(next);
  if (serialised !== cachedSerialised) {
    cachedSerialised = serialised;
    cachedSnapshot = next;
  }
  return cachedSnapshot;
}

const EMPTY: WatchedEntry[] = [];

export function useWatchedEntries(): WatchedEntry[] {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
}
