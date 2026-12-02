/**
 * One shared Mastodon streaming socket per signed-in session. Consumers attach
 * to named streams (`user`, `hashtag`); the manager multiplexes them over a
 * single WebSocket with subscribe/unsubscribe messages, reference-counts each
 * stream, reconnects with jittered exponential backoff, and tells listeners
 * when events may have been missed so they can refetch.
 */

export type StreamKey = { stream: 'user' } | { stream: 'hashtag'; tag: string };

export interface StreamEvent {
  /** Server stream names, e.g. `['user']` or `['hashtag', 'dnd']`. */
  stream: string[];
  event: string;
  /** Parsed, camelCased payload; a status id string for `delete`. */
  payload: unknown;
}

/** `idle` no subscribers; `connecting` socket opening; `open`; `waiting` retry timer pending. */
export type StreamStatus = 'idle' | 'connecting' | 'open' | 'waiting';

/** The slice of WebSocket the manager uses, so tests can supply a fake. */
export interface SocketLike {
  onopen: ((ev: Event) => void) | null;
  onmessage: ((ev: MessageEvent) => void) | null;
  onclose: ((ev: CloseEvent) => void) | null;
  send(data: string): void;
  close(): void;
}

export type SocketFactory = (url: string, protocols: string[]) => SocketLike;

export interface StreamManagerOptions {
  /** Streaming base URL from `configuration.urls.streaming`. */
  url: string;
  accessToken: string;
  createSocket?: SocketFactory;
  random?: () => number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** How long the socket stays open after the last subscriber leaves. */
  idleCloseMs?: number;
  /** A connection must stay open this long before the backoff resets. */
  stableMs?: number;
  /** Called when a listener throws, so one bad listener cannot block others. */
  onError?: (error: unknown) => void;
}

const BASE_DELAY_MS = 1_000;
const MAX_DELAY_MS = 60_000;
const IDLE_CLOSE_MS = 1_000;
const STABLE_MS = 10_000;

const browserSocket: SocketFactory = (url, protocols) => new WebSocket(url, protocols);

/** Delay before retry number `attempt` (0-based): half fixed, half random, capped. */
export function backoffDelay(
  attempt: number,
  random: () => number = Math.random,
  baseMs = BASE_DELAY_MS,
  maxMs = MAX_DELAY_MS,
): number {
  const ceiling = Math.min(maxMs, baseMs * 2 ** attempt);
  return ceiling / 2 + random() * (ceiling / 2);
}

/** snake_case keys to camelCase, as masto does for REST bodies. */
export function camelizeKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(camelizeKeys);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]) => [
      key.startsWith('_') || key.includes(':')
        ? key
        : key.replace(/_+([a-z0-9])/g, (_, c: string) => c.toUpperCase()),
      camelizeKeys(inner),
    ]),
  );
}

/** Decode one server message, or null for errors, heartbeats and malformed data. */
export function parseStreamMessage(raw: unknown): StreamEvent | null {
  if (typeof raw !== 'string') return null;
  let message: unknown;
  try {
    message = JSON.parse(raw);
  } catch {
    return null;
  }
  if (message === null || typeof message !== 'object') return null;
  const { stream, event, payload } = message as Record<string, unknown>;
  if (typeof event !== 'string' || !Array.isArray(stream)) return null;
  const names = stream.filter((s): s is string => typeof s === 'string');
  // The payload is a JSON string, except `delete` whose payload is the bare id.
  if (event === 'delete' || typeof payload !== 'string') {
    return { stream: names, event, payload };
  }
  try {
    return { stream: names, event, payload: camelizeKeys(JSON.parse(payload)) };
  } catch {
    return null;
  }
}

function keyId(key: StreamKey): string {
  return key.stream === 'hashtag' ? `hashtag:${key.tag.toLowerCase()}` : key.stream;
}

/** The subscribe/unsubscribe message body for a stream. */
function controlMessage(type: 'subscribe' | 'unsubscribe', key: StreamKey): string {
  return JSON.stringify(
    key.stream === 'hashtag'
      ? { type, stream: 'hashtag', tag: key.tag }
      : { type, stream: key.stream },
  );
}

function matches(key: StreamKey, event: StreamEvent): boolean {
  if (key.stream === 'user') return event.stream[0] === 'user';
  return event.stream[0] === 'hashtag' && event.stream[1]?.toLowerCase() === key.tag.toLowerCase();
}

type Listener = (event: StreamEvent) => void;

interface Entry {
  key: StreamKey;
  /** One token per subscriber, so the same function can subscribe twice. */
  subscribers: Set<{ listener: Listener }>;
}

export class StreamManager {
  private readonly options: StreamManagerOptions;
  private readonly entries = new Map<string, Entry>();
  private readonly statusListeners = new Set<(status: StreamStatus) => void>();
  private readonly reconnectListeners = new Set<() => void>();
  private socket: SocketLike | null = null;
  private current: StreamStatus = 'idle';
  private attempt = 0;
  private lostEvents = false;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  private stableTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(options: StreamManagerOptions) {
    this.options = options;
  }

  get status(): StreamStatus {
    return this.current;
  }

  /** Attach to a stream. The socket opens on the first subscriber; the returned function detaches. */
  subscribe(key: StreamKey, listener: Listener): () => void {
    const id = keyId(key);
    const subscriber = { listener };
    let entry = this.entries.get(id);
    if (!entry) {
      entry = { key, subscribers: new Set() };
      this.entries.set(id, entry);
      this.send(controlMessage('subscribe', key));
    }
    entry.subscribers.add(subscriber);
    clearTimeout(this.idleTimer);
    this.idleTimer = undefined;
    if (!this.socket && this.retryTimer === undefined) this.connect();

    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.release(id, subscriber);
    };
  }

  /** Subscribe to connection changes; returns the unsubscribe function. */
  onStatus(listener: (status: StreamStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  /** Called after a reconnect, when events may have been missed. */
  onReconnect(listener: () => void): () => void {
    this.reconnectListeners.add(listener);
    return () => {
      this.reconnectListeners.delete(listener);
    };
  }

  /**
   * Reconnect now (the browser came back online). A socket that still looks open
   * may be half-open after a network change, so it is replaced too.
   */
  retryNow(): void {
    if (this.retryTimer !== undefined) {
      clearTimeout(this.retryTimer);
      this.retryTimer = undefined;
      this.connect();
      return;
    }
    const socket = this.socket;
    if (!socket || this.entries.size === 0) return;
    this.socket = null;
    clearTimeout(this.stableTimer);
    this.stableTimer = undefined;
    this.attempt = 0;
    this.lostEvents = true;
    socket.close();
    this.connect();
  }

  /** Close the socket and drop pending retries; a later subscribe reopens it. */
  close(): void {
    clearTimeout(this.idleTimer);
    clearTimeout(this.retryTimer);
    clearTimeout(this.stableTimer);
    this.idleTimer = this.retryTimer = this.stableTimer = undefined;
    const socket = this.socket;
    this.socket = null;
    this.attempt = 0;
    this.lostEvents = false;
    this.setStatus('idle');
    socket?.close();
  }

  private release(id: string, subscriber: { listener: Listener }): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    entry.subscribers.delete(subscriber);
    if (entry.subscribers.size > 0) return;
    this.entries.delete(id);
    this.send(controlMessage('unsubscribe', entry.key));
    if (this.entries.size === 0) {
      // Short grace so a remount (React StrictMode, route change) keeps the socket.
      this.idleTimer = setTimeout(() => {
        this.idleTimer = undefined;
        this.close();
      }, this.options.idleCloseMs ?? IDLE_CLOSE_MS);
    }
  }

  private send(data: string): void {
    if (this.current !== 'open') return;
    try {
      this.socket?.send(data);
    } catch {
      // The socket is closing; the close handler will resubscribe on reconnect.
    }
  }

  private setStatus(status: StreamStatus): void {
    if (this.current === status) return;
    this.current = status;
    for (const listener of this.statusListeners) listener(status);
  }

  private connect(): void {
    this.setStatus('connecting');
    let socket: SocketLike;
    try {
      const url = new URL('/api/v1/streaming', this.options.url).toString();
      socket = (this.options.createSocket ?? browserSocket)(url, [this.options.accessToken]);
    } catch {
      this.dropped();
      return;
    }
    this.socket = socket;
    socket.onopen = () => {
      if (this.socket === socket) this.opened();
    };
    socket.onmessage = (ev) => {
      if (this.socket === socket) this.dispatch(ev.data);
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.dropped();
    };
  }

  private opened(): void {
    this.setStatus('open');
    for (const { key } of this.entries.values()) this.send(controlMessage('subscribe', key));
    this.stableTimer = setTimeout(() => {
      this.attempt = 0;
    }, this.options.stableMs ?? STABLE_MS);
    if (this.lostEvents) {
      this.lostEvents = false;
      for (const listener of this.reconnectListeners) listener();
    }
  }

  private dropped(): void {
    clearTimeout(this.stableTimer);
    this.stableTimer = undefined;
    if (this.entries.size === 0) {
      this.setStatus('idle');
      return;
    }
    this.lostEvents = true;
    const delay = backoffDelay(
      this.attempt,
      this.options.random,
      this.options.baseDelayMs,
      this.options.maxDelayMs,
    );
    this.attempt += 1;
    this.setStatus('waiting');
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      this.connect();
    }, delay);
  }

  private dispatch(raw: unknown): void {
    const event = parseStreamMessage(raw);
    if (!event) return;
    for (const entry of this.entries.values()) {
      if (!matches(entry.key, event)) continue;
      for (const { listener } of entry.subscribers) {
        try {
          listener(event);
        } catch (error) {
          this.options.onError?.(error);
        }
      }
    }
  }
}
