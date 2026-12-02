import { useSyncExternalStore } from 'react';
import type { mastodon } from 'masto';
import { httpStatus } from './apiErrors';
import { activeInstanceUrl } from './auth';
import { compareIds } from './ids';
import { STORAGE_KEYS } from './storage';

/** The two timelines Mastodon stores read markers for. Tag boards have none. */
export type MarkerTimeline = 'home' | 'notifications';

const STORAGE_KEY = STORAGE_KEYS.markers;
const EVENT_NAME = 'mastoforum:markers-changed';

/** The newer of two ids; a missing id loses to a present one. */
export function laterId(a: string | null | undefined, b: string | null | undefined): string | undefined {
  if (!a) return b || undefined;
  if (!b) return a;
  return compareIds(a, b) >= 0 ? a : b;
}

/** The newest id in a list, or undefined when it is empty. */
export function newestId(ids: readonly string[]): string | undefined {
  return ids.reduce<string | undefined>((best, id) => laterId(best, id), undefined);
}

/** Servers without the markers API (or a token without its scope) answer 404, 405, 501 or 403. */
export function isMarkersUnsupported(err: unknown): boolean {
  const status = httpStatus(err);
  return status === 404 || status === 405 || status === 501 || status === 403;
}

type LocalMarkers = Record<string, Partial<Record<MarkerTimeline, string>>>;

function readLocal(): LocalMarkers {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as LocalMarkers) : {};
  } catch {
    return {};
  }
}

/** Ids are only meaningful on the server that issued them, so markers are stored per instance. */
const instanceKey = () => activeInstanceUrl() ?? '';

export function getLocalMarker(timeline: MarkerTimeline): string | undefined {
  return readLocal()[instanceKey()]?.[timeline];
}

/** Store a marker locally; an id that is not newer than the stored one is ignored. Returns whether it moved. */
export function saveLocalMarker(timeline: MarkerTimeline, id: string): boolean {
  const all = readLocal();
  const key = instanceKey();
  const current = all[key]?.[timeline];
  if (current && compareIds(id, current) <= 0) return false;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...all, [key]: { ...all[key], [timeline]: id } }));
    window.dispatchEvent(new Event(EVENT_NAME));
  } catch {
    /* localStorage may be unavailable (private mode, disabled). */
    return false;
  }
  return true;
}

function subscribeLocal(callback: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) callback();
  };
  window.addEventListener(EVENT_NAME, callback);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(EVENT_NAME, callback);
    window.removeEventListener('storage', onStorage);
  };
}

/** The locally stored marker, live across tabs. */
export function useLocalMarker(timeline: MarkerTimeline): string | undefined {
  return useSyncExternalStore(
    subscribeLocal,
    () => getLocalMarker(timeline),
    () => undefined,
  );
}

/** Instances that rejected the markers API this session, so it is not asked again. */
const unsupportedInstances = new Set<string>();

export function markersUnsupported(instance = instanceKey()): boolean {
  return unsupportedInstances.has(instance);
}

function noteUnsupported(instance: string): void {
  unsupportedInstances.add(instance);
}

/**
 * The server's marker for a timeline. Returns null when the server has none or
 * does not support markers; other failures throw.
 */
export async function fetchServerMarker(
  client: mastodon.rest.Client,
  timeline: MarkerTimeline,
): Promise<string | null> {
  // Read the instance before the await: an account switch must not blame the new server.
  const instance = instanceKey();
  if (markersUnsupported(instance)) return null;
  try {
    const markers = await client.v1.markers.fetch({ timeline: [timeline] });
    return markers[timeline]?.lastReadId ?? null;
  } catch (err) {
    if (!isMarkersUnsupported(err)) throw err;
    noteUnsupported(instance);
    return null;
  }
}

export interface MarkerWriter {
  /** Queue an id. The write fires after `delayMs` without a newer call. */
  schedule(id: string): void;
  /** Send the queued id now; resolves when the write settles. */
  flush(): Promise<void>;
  /** Record the id the server already holds, so older ids are never sent. */
  noteServer(id: string | null | undefined): void;
}

/**
 * Debounced, forward-only marker writes. Only the newest queued id is sent, an
 * id that is not newer than the last acknowledged one is dropped, and a server
 * that rejects the API (see {@link isMarkersUnsupported}) switches writes off.
 */
export function createMarkerWriter(
  write: (id: string) => Promise<void>,
  delayMs: number,
): MarkerWriter {
  let pending: string | undefined;
  let acknowledged: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disabled = false;
  let inFlight: Promise<void> = Promise.resolve();
  // Bound to the account that created the writer, so a late rejection after a switch blames the right server.
  const instance = instanceKey();

  const send = async () => {
    const id = pending;
    pending = undefined;
    if (!id || disabled) return;
    // The server marker can load after this id was queued; never write behind it.
    if (acknowledged && compareIds(id, acknowledged) <= 0) return;
    try {
      await write(id);
      acknowledged = laterId(acknowledged, id);
    } catch (err) {
      if (isMarkersUnsupported(err)) {
        disabled = true;
        noteUnsupported(instance);
      } else {
        // Transient failure: keep the id so the next schedule or flush retries it.
        pending = laterId(pending, id);
      }
    }
  };

  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    inFlight = inFlight.then(send);
    return inFlight;
  };

  return {
    schedule(id) {
      if (disabled || markersUnsupported(instance)) return;
      if (acknowledged && compareIds(id, acknowledged) <= 0) return;
      pending = laterId(pending, id);
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), delayMs);
    },
    flush,
    noteServer(id) {
      acknowledged = laterId(acknowledged, id);
    },
  };
}
