import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider, type InfiniteData } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useBoardStream } from '../hooks/api/useBoardStream';
import type { FeedPage } from '../hooks/api/useFeedTimeline';
import StreamProvider from './StreamProvider';
import { usePollInterval, useStreamUp } from './StreamContext';

const auth = vi.hoisted(() => ({
  credentials: { url: 'https://home.example', token: 'tok' } as { url: string; token: string } | null,
  streamingUrl: 'wss://stream.example' as string | null,
}));

vi.mock('./AuthContext', () => ({ useAuth: () => ({ credentials: auth.credentials }) }));
vi.mock('../utils/instanceConfig', () => ({ getStreamingUrl: () => auth.streamingUrl }));

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  sent: Record<string, unknown>[] = [];
  closed = false;
  readonly url: string;
  readonly protocols: string[];
  constructor(url: string, protocols: string[]) {
    this.url = url;
    this.protocols = protocols;
    FakeWebSocket.instances.push(this);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.closed = true;
  }
  push(stream: string[], event: string, payload: unknown) {
    this.onmessage?.({ data: JSON.stringify({ stream, event, payload: JSON.stringify(payload) }) });
  }
}

const sockets = () => FakeWebSocket.instances;
const status = (id: string) => ({ id, inReplyToId: null, tags: [{ name: 'dnd' }] }) as unknown as mastodon.v1.Status;

function setup<T>(hook: () => T) {
  const qc = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <StreamProvider>{children}</StreamProvider>
    </QueryClientProvider>
  );
  return { qc, ...renderHook(hook, { wrapper }) };
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeWebSocket.instances = [];
  auth.credentials = { url: 'https://home.example', token: 'tok' };
  auth.streamingUrl = 'wss://stream.example';
  vi.stubGlobal('WebSocket', FakeWebSocket);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('StreamProvider', () => {
  it('opens one socket for the session and subscribes to the user stream', () => {
    setup(() => useStreamUp());
    expect(sockets()).toHaveLength(1);
    expect(sockets()[0].url).toBe('wss://stream.example/api/v1/streaming');
    expect(sockets()[0].protocols).toEqual(['tok']);
    act(() => sockets()[0].onopen?.());
    expect(sockets()[0].sent).toEqual([{ type: 'subscribe', stream: 'user' }]);
  });

  it('shares that socket with board hashtag streams', () => {
    setup(() => useBoardStream('dnd'));
    expect(sockets()).toHaveLength(1);
    act(() => sockets()[0].onopen?.());
    expect(sockets()[0].sent).toHaveLength(2);
    expect(sockets()[0].sent).toEqual(
      expect.arrayContaining([
        { type: 'subscribe', stream: 'user' },
        { type: 'subscribe', stream: 'hashtag', tag: 'dnd' },
      ]),
    );
  });

  it('reports the stream as up only while the socket is open', () => {
    const { result } = setup(() => useStreamUp());
    expect(result.current).toBe(false);
    act(() => sockets()[0].onopen?.());
    expect(result.current).toBe(true);
    act(() => sockets()[0].onclose?.());
    expect(result.current).toBe(false);
  });

  it('polls fast while the stream is down and slowly (or never) while it is up', () => {
    const { result } = setup(() => [usePollInterval(60_000, 300_000), usePollInterval(120_000)]);
    expect(result.current).toEqual([60_000, 120_000]);
    act(() => sockets()[0].onopen?.());
    expect(result.current).toEqual([300_000, false]);
  });

  it('writes user-stream events into the query cache', () => {
    const { qc } = setup(() => useStreamUp());
    qc.setQueryData<InfiniteData<FeedPage>>(['feed', 'home'], {
      pages: [{ topics: [status('a')], lastId: 'a' }],
      pageParams: [undefined],
    });
    qc.setQueryData(['notificationCount'], 0);
    act(() => sockets()[0].onopen?.());

    act(() => sockets()[0].push(['user'], 'update', { ...status('b'), in_reply_to_id: null }));
    act(() => sockets()[0].push(['user'], 'notification', { id: 'n', type: 'favourite' }));

    expect(qc.getQueryData<InfiniteData<FeedPage>>(['feed', 'home'])?.pages[0].topics.map((s) => s.id)).toEqual([
      'b',
      'a',
    ]);
    expect(qc.getQueryData(['notificationCount'])).toBe(1);
  });

  it('writes hashtag events into the matching board', () => {
    const { qc } = setup(() => useBoardStream('dnd'));
    qc.setQueryData<InfiniteData<mastodon.v1.Status[]>>(['board', 'dnd', '', '', ''], {
      pages: [[status('a')]],
      pageParams: [undefined],
    });
    act(() => sockets()[0].onopen?.());
    act(() => sockets()[0].push(['hashtag', 'dnd'], 'update', status('b')));
    const board = qc.getQueryData<InfiniteData<mastodon.v1.Status[]>>(['board', 'dnd', '', '', '']);
    expect(board?.pages[0].map((s) => s.id)).toEqual(['b', 'a']);
  });

  it('reconnects with backoff, resubscribes, and refetches after the gap', () => {
    const { qc } = setup(() => useBoardStream('dnd'));
    qc.setQueryData(['notificationCount'], 3);
    act(() => sockets()[0].onopen?.());
    act(() => sockets()[0].onclose?.());
    expect(sockets()).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(sockets()).toHaveLength(2);
    expect(qc.getQueryState(['notificationCount'])?.isInvalidated).toBe(false);

    act(() => sockets()[1].onopen?.());
    expect(sockets()[1].sent).toHaveLength(2);
    expect(sockets()[1].sent).toEqual(
      expect.arrayContaining([
        { type: 'subscribe', stream: 'user' },
        { type: 'subscribe', stream: 'hashtag', tag: 'dnd' },
      ]),
    );
    expect(qc.getQueryState(['notificationCount'])?.isInvalidated).toBe(true);
  });

  it('reconnects at once when the browser comes back online', () => {
    setup(() => useStreamUp());
    act(() => sockets()[0].onopen?.());
    act(() => sockets()[0].onclose?.());
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(sockets()).toHaveLength(2);
  });

  it('opens no socket when signed out or when the server advertises no streaming URL', () => {
    auth.credentials = null;
    setup(() => useStreamUp());
    auth.credentials = { url: 'https://home.example', token: 'tok' };
    auth.streamingUrl = null;
    const { result } = setup(() => usePollInterval(60_000, 300_000));
    expect(sockets()).toHaveLength(0);
    expect(result.current).toBe(60_000);
  });

  it('closes the socket when the provider unmounts', () => {
    const { unmount } = setup(() => useStreamUp());
    unmount();
    expect(sockets()[0].closed).toBe(true);
  });
});
