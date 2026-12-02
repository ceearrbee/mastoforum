import { useSyncExternalStore } from 'react';
import { STORAGE_KEYS } from './storage';

/** Last time each board (lower-cased tag) was opened, in epoch ms. */
export type BoardVisits = Record<string, number>;

const STORAGE_KEY = STORAGE_KEYS.boardVisits;
const EVENT_NAME = 'mastoforum:board-visits-changed';
/** Oldest visits drop off past this many boards. */
const MAX_BOARDS = 200;

export function getBoardVisits(): BoardVisits {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, number] => typeof entry[1] === 'number'),
    );
  } catch {
    return {};
  }
}

export function recordBoardVisit(tag: string, now = Date.now()): void {
  const visits = { ...getBoardVisits(), [tag.toLowerCase()]: now };
  const kept = Object.entries(visits)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_BOARDS);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(kept)));
    window.dispatchEvent(new Event(EVENT_NAME));
  } catch {
    /* localStorage may be unavailable (private mode, disabled). */
  }
}

/** A board has news when its newest topic is later than the last visit, or it was never opened. */
export function boardHasNews(
  visits: BoardVisits,
  tag: string,
  newestTopicAt: string | undefined,
): boolean {
  if (!newestTopicAt) return false;
  const visited = visits[tag.toLowerCase()];
  return visited === undefined || new Date(newestTopicAt).getTime() > visited;
}

function subscribe(callback: () => void): () => void {
  const storageHandler = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) callback();
  };
  window.addEventListener(EVENT_NAME, callback);
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(EVENT_NAME, callback);
    window.removeEventListener('storage', storageHandler);
  };
}

let cachedSnapshot: BoardVisits = getBoardVisits();
let cachedSerialised = JSON.stringify(cachedSnapshot);

function getSnapshot(): BoardVisits {
  const next = getBoardVisits();
  const serialised = JSON.stringify(next);
  if (serialised !== cachedSerialised) {
    cachedSerialised = serialised;
    cachedSnapshot = next;
  }
  return cachedSnapshot;
}

const EMPTY: BoardVisits = {};

export function useBoardVisits(): BoardVisits {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
}
