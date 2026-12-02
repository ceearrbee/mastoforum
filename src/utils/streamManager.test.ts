import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  StreamManager,
  backoffDelay,
  camelizeKeys,
  parseStreamMessage,
  type SocketLike,
  type StreamEvent,
  type StreamStatus,
} from './streamManager';

class FakeSocket implements SocketLike {
  onopen: SocketLike['onopen'] = null;
  onmessage: SocketLike['onmessage'] = null;
  onclose: SocketLike['onclose'] = null;
  sent: Record<string, unknown>[] = [];
  closed = false;
  readonly url: string;
  readonly protocols: string[];
  constructor(url: string, protocols: string[]) {
    this.url = url;
    this.protocols = protocols;
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.closed = true;
  }
  open() {
    this.onopen?.(new Event('open'));
  }
  /** The server drops the connection. */
  drop() {
    this.onclose?.({} as CloseEvent);
  }
  receive(message: unknown) {
    this.onmessage?.({ data: typeof message === 'string' ? message : JSON.stringify(message) } as MessageEvent);
  }
}

const frame = (stream: string[], event: string, payload?: unknown) => ({
  stream,
  event,
  ...(payload === undefined
    ? {}
    : { payload: event === 'delete' ? payload : JSON.stringify(payload) }),
});

let sockets: FakeSocket[];

function makeManager(overrides: Partial<ConstructorParameters<typeof StreamManager>[0]> = {}) {
  return new StreamManager({
    url: 'wss://stream.example',
    accessToken: 'tok',
    createSocket: (url, protocols) => {
      const socket = new FakeSocket(url, protocols);
      sockets.push(socket);
      return socket;
    },
    // random() = 0 gives the minimum delay: half the capped exponential.
    random: () => 0,
    ...overrides,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  sockets = [];
});

afterEach(() => {
  vi.useRealTimers();
});

describe('backoffDelay', () => {
  it('doubles the ceiling each attempt and jitters between half and all of it', () => {
    expect(backoffDelay(0, () => 0)).toBe(500);
    expect(backoffDelay(0, () => 1)).toBe(1000);
    expect(backoffDelay(1, () => 0)).toBe(1000);
    expect(backoffDelay(3, () => 0.5)).toBe(6000);
  });

  it('caps the delay at 60 seconds, even for huge attempt counts', () => {
    expect(backoffDelay(6, () => 1)).toBe(60_000);
    expect(backoffDelay(50, () => 1)).toBe(60_000);
    expect(backoffDelay(50, () => 0)).toBe(30_000);
  });
});

describe('parseStreamMessage', () => {
  it('decodes the JSON payload and camelCases its keys', () => {
    const event = parseStreamMessage(
      JSON.stringify(frame(['user'], 'update', { id: '1', in_reply_to_id: null, account: { display_name: 'A' } })),
    );
    expect(event).toEqual({
      stream: ['user'],
      event: 'update',
      payload: { id: '1', inReplyToId: null, account: { displayName: 'A' } },
    });
  });

  it('keeps a delete payload as the bare status id', () => {
    expect(parseStreamMessage(JSON.stringify(frame(['user'], 'delete', '42')))?.payload).toBe('42');
  });

  it('passes events without a payload through', () => {
    expect(parseStreamMessage(JSON.stringify(frame(['user'], 'filters_changed')))).toEqual({
      stream: ['user'],
      event: 'filters_changed',
      payload: undefined,
    });
  });

  it('returns null for errors, non-JSON and non-string data', () => {
    expect(parseStreamMessage('{"error":"Unknown stream type"}')).toBeNull();
    expect(parseStreamMessage('not json')).toBeNull();
    expect(parseStreamMessage(new ArrayBuffer(2))).toBeNull();
    expect(parseStreamMessage(JSON.stringify({ stream: ['user'], event: 'update', payload: '{bad' }))).toBeNull();
  });

  it('leaves underscore-prefixed and colon keys alone', () => {
    expect(camelizeKeys({ _destroy: 1, 'posting:default:visibility': 'x', media_attachments: [{ preview_url: 'u' }] })).toEqual({
      _destroy: 1,
      'posting:default:visibility': 'x',
      mediaAttachments: [{ previewUrl: 'u' }],
    });
  });
});

describe('StreamManager connection', () => {
  it('stays closed until the first subscriber, then opens one socket with the token', () => {
    const manager = makeManager();
    expect(sockets).toHaveLength(0);
    manager.subscribe({ stream: 'user' }, () => {});
    manager.subscribe({ stream: 'hashtag', tag: 'dnd' }, () => {});
    expect(sockets).toHaveLength(1);
    expect(sockets[0].url).toBe('wss://stream.example/api/v1/streaming');
    expect(sockets[0].protocols).toEqual(['tok']);
    expect(manager.status).toBe('connecting');
  });

  it('subscribes every stream once the socket opens', () => {
    const manager = makeManager();
    manager.subscribe({ stream: 'user' }, () => {});
    manager.subscribe({ stream: 'hashtag', tag: 'dnd' }, () => {});
    expect(sockets[0].sent).toEqual([]);
    sockets[0].open();
    expect(manager.status).toBe('open');
    expect(sockets[0].sent).toEqual([
      { type: 'subscribe', stream: 'user' },
      { type: 'subscribe', stream: 'hashtag', tag: 'dnd' },
    ]);
  });

  it('subscribes a stream added while open straight away', () => {
    const manager = makeManager();
    manager.subscribe({ stream: 'user' }, () => {});
    sockets[0].open();
    manager.subscribe({ stream: 'hashtag', tag: 'art' }, () => {});
    expect(sockets[0].sent.at(-1)).toEqual({ type: 'subscribe', stream: 'hashtag', tag: 'art' });
  });

  it('reports status changes to listeners', () => {
    const manager = makeManager();
    const seen: StreamStatus[] = [];
    manager.onStatus((s) => seen.push(s));
    manager.subscribe({ stream: 'user' }, () => {});
    sockets[0].open();
    sockets[0].drop();
    vi.advanceTimersByTime(500);
    expect(seen).toEqual(['connecting', 'open', 'waiting', 'connecting']);
  });
});

describe('StreamManager reference counting', () => {
  it('sends one subscribe for two subscribers and one unsubscribe after the last leaves', () => {
    const manager = makeManager();
    manager.subscribe({ stream: 'user' }, () => {});
    sockets[0].open();
    const first = manager.subscribe({ stream: 'hashtag', tag: 'DnD' }, () => {});
    const second = manager.subscribe({ stream: 'hashtag', tag: 'dnd' }, () => {});
    const hashtagMessages = () => sockets[0].sent.filter((m) => m.stream === 'hashtag');
    expect(hashtagMessages()).toHaveLength(1);

    first();
    expect(hashtagMessages()).toHaveLength(1);
    second();
    expect(hashtagMessages().map((m) => m.type)).toEqual(['subscribe', 'unsubscribe']);
  });

  it('ignores a second call to the same unsubscribe function', () => {
    const manager = makeManager();
    manager.subscribe({ stream: 'user' }, () => {});
    sockets[0].open();
    const keep = vi.fn();
    manager.subscribe({ stream: 'hashtag', tag: 'a' }, keep);
    const stop = manager.subscribe({ stream: 'hashtag', tag: 'a' }, () => {});
    stop();
    stop();
    expect(sockets[0].sent.filter((m) => m.type === 'unsubscribe')).toHaveLength(0);
  });

  it('closes the socket a second after the last subscriber leaves', () => {
    const manager = makeManager();
    const stop = manager.subscribe({ stream: 'user' }, () => {});
    sockets[0].open();
    stop();
    expect(sockets[0].closed).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(sockets[0].closed).toBe(true);
    expect(manager.status).toBe('idle');
  });

  it('keeps the socket when a subscriber returns within the grace period', () => {
    const manager = makeManager();
    const stop = manager.subscribe({ stream: 'user' }, () => {});
    sockets[0].open();
    stop();
    vi.advanceTimersByTime(500);
    manager.subscribe({ stream: 'user' }, () => {});
    vi.advanceTimersByTime(5000);
    expect(sockets).toHaveLength(1);
    expect(sockets[0].closed).toBe(false);
  });

  it('opens a fresh socket for a subscriber that arrives after close()', () => {
    const manager = makeManager();
    manager.subscribe({ stream: 'user' }, () => {});
    manager.close();
    manager.subscribe({ stream: 'user' }, () => {});
    expect(sockets).toHaveLength(2);
  });
});

describe('StreamManager event routing', () => {
  function open(manager: StreamManager) {
    const user = vi.fn<(e: StreamEvent) => void>();
    const dnd = vi.fn<(e: StreamEvent) => void>();
    manager.subscribe({ stream: 'user' }, user);
    manager.subscribe({ stream: 'hashtag', tag: 'dnd' }, dnd);
    sockets[0].open();
    return { user, dnd };
  }

  it('delivers user events to user listeners and tag events to the matching tag', () => {
    const manager = makeManager();
    const { user, dnd } = open(manager);
    sockets[0].receive(frame(['user'], 'update', { id: '1' }));
    sockets[0].receive(frame(['hashtag', 'DnD'], 'update', { id: '2' }));
    sockets[0].receive(frame(['hashtag', 'other'], 'update', { id: '3' }));

    expect(user.mock.calls.map(([e]) => e.payload)).toEqual([{ id: '1' }]);
    expect(dnd.mock.calls.map(([e]) => e.payload)).toEqual([{ id: '2' }]);
  });

  it('delivers to every subscriber of a stream', () => {
    const manager = makeManager();
    const a = vi.fn();
    const b = vi.fn();
    manager.subscribe({ stream: 'user' }, a);
    manager.subscribe({ stream: 'user' }, b);
    sockets[0].open();
    sockets[0].receive(frame(['user'], 'delete', '9'));
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('stops delivering to a subscriber that left', () => {
    const manager = makeManager();
    const gone = vi.fn();
    manager.subscribe({ stream: 'user' }, () => {});
    const stop = manager.subscribe({ stream: 'user' }, gone);
    sockets[0].open();
    stop();
    sockets[0].receive(frame(['user'], 'update', { id: '1' }));
    expect(gone).not.toHaveBeenCalled();
  });

  it('reports a throwing listener and still reaches the others', () => {
    const onError = vi.fn();
    const manager = makeManager({ onError });
    const boom = new Error('boom');
    const after = vi.fn();
    manager.subscribe({ stream: 'user' }, () => {
      throw boom;
    });
    manager.subscribe({ stream: 'user' }, after);
    sockets[0].open();
    sockets[0].receive(frame(['user'], 'update', { id: '1' }));
    expect(onError).toHaveBeenCalledWith(boom);
    expect(after).toHaveBeenCalledTimes(1);
  });

  it('ignores malformed messages', () => {
    const manager = makeManager();
    const { user } = open(manager);
    sockets[0].receive('{"error":"nope"}');
    sockets[0].receive('garbage');
    expect(user).not.toHaveBeenCalled();
  });
});

describe('StreamManager reconnect', () => {
  it('retries after the backoff delay and resubscribes every stream', () => {
    const manager = makeManager();
    manager.subscribe({ stream: 'user' }, () => {});
    manager.subscribe({ stream: 'hashtag', tag: 'dnd' }, () => {});
    sockets[0].open();
    sockets[0].drop();
    expect(manager.status).toBe('waiting');

    vi.advanceTimersByTime(499);
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);

    sockets[1].open();
    expect(sockets[1].sent).toEqual([
      { type: 'subscribe', stream: 'user' },
      { type: 'subscribe', stream: 'hashtag', tag: 'dnd' },
    ]);
  });

  it('does not resubscribe a stream whose last subscriber left while down', () => {
    const manager = makeManager();
    manager.subscribe({ stream: 'user' }, () => {});
    const stop = manager.subscribe({ stream: 'hashtag', tag: 'dnd' }, () => {});
    sockets[0].open();
    sockets[0].drop();
    stop();
    vi.advanceTimersByTime(500);
    sockets[1].open();
    expect(sockets[1].sent).toEqual([{ type: 'subscribe', stream: 'user' }]);
  });

  it('doubles the wait for each consecutive failure', () => {
    const manager = makeManager();
    manager.subscribe({ stream: 'user' }, () => {});
    sockets[0].drop();
    vi.advanceTimersByTime(500);
    sockets[1].drop();
    vi.advanceTimersByTime(999);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(3);
    sockets[2].drop();
    vi.advanceTimersByTime(2000);
    expect(sockets).toHaveLength(4);
  });

  it('resets the backoff once a connection has stayed open for 10 seconds', () => {
    const manager = makeManager();
    manager.subscribe({ stream: 'user' }, () => {});
    sockets[0].drop();
    vi.advanceTimersByTime(500);
    sockets[1].drop();
    vi.advanceTimersByTime(1000);
    sockets[2].open();
    vi.advanceTimersByTime(10_000);
    sockets[2].drop();
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(4);
  });

  it('does not reset the backoff for a connection that drops right after opening', () => {
    const manager = makeManager();
    manager.subscribe({ stream: 'user' }, () => {});
    sockets[0].open();
    sockets[0].drop();
    vi.advanceTimersByTime(500);
    sockets[1].open();
    vi.advanceTimersByTime(2000);
    sockets[1].drop();
    vi.advanceTimersByTime(999);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(3);
  });

  it('tells reconnect listeners about the gap, but not on the first open', () => {
    const manager = makeManager();
    const onReconnect = vi.fn();
    manager.onReconnect(onReconnect);
    manager.subscribe({ stream: 'user' }, () => {});
    sockets[0].open();
    expect(onReconnect).not.toHaveBeenCalled();

    sockets[0].drop();
    vi.advanceTimersByTime(500);
    sockets[1].open();
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });

  it('reports one gap after several failed attempts', () => {
    const manager = makeManager();
    const onReconnect = vi.fn();
    manager.onReconnect(onReconnect);
    manager.subscribe({ stream: 'user' }, () => {});
    sockets[0].drop();
    vi.advanceTimersByTime(500);
    sockets[1].drop();
    vi.advanceTimersByTime(1000);
    sockets[2].open();
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });

  it('ignores messages from a socket it already replaced', () => {
    const manager = makeManager();
    const user = vi.fn();
    manager.subscribe({ stream: 'user' }, user);
    sockets[0].open();
    sockets[0].drop();
    vi.advanceTimersByTime(500);
    sockets[1].open();
    sockets[0].receive(frame(['user'], 'update', { id: 'late' }));
    expect(user).not.toHaveBeenCalled();
  });

  it('retries when the socket cannot be created', () => {
    let attempts = 0;
    const manager = makeManager({
      createSocket: (url, protocols) => {
        attempts += 1;
        if (attempts === 1) throw new Error('blocked by CSP');
        const socket = new FakeSocket(url, protocols);
        sockets.push(socket);
        return socket;
      },
    });
    manager.subscribe({ stream: 'user' }, () => {});
    expect(manager.status).toBe('waiting');
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(1);
  });

  it('retryNow skips the wait', () => {
    const manager = makeManager();
    manager.subscribe({ stream: 'user' }, () => {});
    sockets[0].drop();
    manager.retryNow();
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(2);
  });

  it('retryNow replaces an open socket, resubscribes and reports the gap', () => {
    const manager = makeManager();
    const onReconnect = vi.fn();
    manager.onReconnect(onReconnect);
    const user = vi.fn();
    manager.subscribe({ stream: 'user' }, user);
    sockets[0].open();
    manager.retryNow();
    expect(sockets[0].closed).toBe(true);
    expect(sockets).toHaveLength(2);
    sockets[0].drop();
    sockets[0].receive(frame(['user'], 'update', { id: 'stale' }));
    expect(user).not.toHaveBeenCalled();
    sockets[1].open();
    expect(sockets[1].sent).toEqual([{ type: 'subscribe', stream: 'user' }]);
    expect(onReconnect).toHaveBeenCalledTimes(1);
    expect(sockets).toHaveLength(2);
  });

  it('retryNow does nothing without subscribers', () => {
    const manager = makeManager();
    const stop = manager.subscribe({ stream: 'user' }, () => {});
    sockets[0].open();
    stop();
    manager.retryNow();
    expect(sockets).toHaveLength(1);
  });

  it('does not reconnect when nobody is subscribed', () => {
    const manager = makeManager();
    const stop = manager.subscribe({ stream: 'user' }, () => {});
    sockets[0].open();
    stop();
    sockets[0].drop();
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(1);
    expect(manager.status).toBe('idle');
  });

  it('close() cancels a pending retry', () => {
    const manager = makeManager();
    manager.subscribe({ stream: 'user' }, () => {});
    sockets[0].drop();
    manager.close();
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(1);
  });
});
