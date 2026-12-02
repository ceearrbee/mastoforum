import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { mergeStreamedStatus, threadQueryOptions, useThread, type ThreadData } from './useThread';

const credentials = { url: 'https://home.example', token: 't' };

/**
 * Mirror masto's action proxy: an action like `favourite` is callable, but
 * accessing `call`/`apply`/`bind` on it yields `undefined` (masto's proxy lists
 * them as SPECIAL_PROPERTIES). A plain `vi.fn()` has a real `.call`, so it would
 * hide the very bug this test guards against — hence the hand-rolled proxy.
 */
const PROXY_SPECIAL = new Set(['then', 'catch', 'finally', 'call', 'apply', 'bind']);
function mastoAction(impl: () => Promise<unknown>) {
  return new Proxy(impl, {
    get(target, prop) {
      if (typeof prop === 'string' && PROXY_SPECIAL.has(prop)) return undefined;
      return Reflect.get(target, prop);
    },
  });
}

const favourite = vi.fn(() => Promise.resolve({} as mastodon.v1.Status));
const select = vi.fn(() => ({ favourite: mastoAction(favourite) }));
const client = { v1: { statuses: { $select: select } } } as unknown as mastodon.rest.Client;

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ client, credentials }),
}));

function wrapper(qc: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
}

const mainPost = {
  id: 'p1',
  favourited: false,
  favouritesCount: 0,
} as unknown as mastodon.v1.Status;

describe('useThread handleAction', () => {
  it('invokes the masto action and leaves no error', async () => {
    favourite.mockClear();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData<ThreadData>(['thread', 'p1'], {
      mainPost,
      ancestors: [],
      descendants: [],
    });

    const { result } = renderHook(() => useThread('p1', { onRootDeleted: () => {} }), {
      wrapper: wrapper(qc),
    });

    await result.current.handleAction('p1', 'favourite');

    expect(favourite).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.actionError).toBeNull());
  });
});

describe('mergeStreamedStatus', () => {
  const status = (id: string, extra: Partial<mastodon.v1.Status> = {}) =>
    ({ id, content: id, inReplyToId: null, ...extra }) as unknown as mastodon.v1.Status;

  const prev: ThreadData = {
    mainPost: status('root'),
    ancestors: [status('anc')],
    descendants: [status('r1', { inReplyToId: 'root' }), status('r2', { inReplyToId: 'r1' })],
  };

  it('replaces an edited reply in place without changing the order', () => {
    const edited = status('r1', { content: 'edited', inReplyToId: 'root' });
    const next = mergeStreamedStatus(prev, edited);
    expect(next.descendants.map((p) => p.id)).toEqual(['r1', 'r2']);
    expect(next.descendants[0]).toBe(edited);
  });

  it('replaces the root post and an ancestor when they are edited', () => {
    const root = status('root', { content: 'edited root' });
    const anc = status('anc', { content: 'edited anc' });
    expect(mergeStreamedStatus(prev, root).mainPost).toBe(root);
    expect(mergeStreamedStatus(prev, anc).ancestors[0]).toBe(anc);
  });

  it('appends a new reply to the root or to a visible reply', () => {
    const toRoot = status('r3', { inReplyToId: 'root' });
    const toReply = status('r4', { inReplyToId: 'r2' });
    expect(mergeStreamedStatus(prev, toRoot).descendants.map((p) => p.id)).toEqual([
      'r1',
      'r2',
      'r3',
    ]);
    expect(mergeStreamedStatus(prev, toReply).descendants.map((p) => p.id)).toEqual([
      'r1',
      'r2',
      'r4',
    ]);
  });

  it('drops a reply to an ancestor, which is not part of this post\'s replies', () => {
    const toAncestor = status('a1', { inReplyToId: 'anc' });
    expect(mergeStreamedStatus(prev, toAncestor)).toBe(prev);
  });

  it('returns the same object for a status outside the thread', () => {
    expect(mergeStreamedStatus(prev, status('x', { inReplyToId: 'elsewhere' }))).toBe(prev);
    expect(mergeStreamedStatus(prev, status('y'))).toBe(prev);
  });

  it('does not mutate the previous thread data', () => {
    const before = JSON.stringify(prev);
    mergeStreamedStatus(prev, status('r1', { content: 'edited', inReplyToId: 'root' }));
    mergeStreamedStatus(prev, status('r5', { inReplyToId: 'root' }));
    expect(JSON.stringify(prev)).toBe(before);
  });
});

describe('useThread async context refresh', () => {
  it('polls the refresh id, then refetches the thread', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const contextRaw = vi.fn(async () => ({
      data: { ancestors: [], descendants: [] },
      headers: new Headers({ 'Mastodon-Async-Refresh': 'id="r1", retry=2' }),
    }));
    const fetchStatus = vi.fn(async () => mainPost);
    select.mockImplementation(
      () =>
        ({
          favourite: mastoAction(favourite),
          fetch: fetchStatus,
          context: { fetch: Object.assign(vi.fn(), { $raw: contextRaw }) },
        }) as never,
    );
    const poll = vi.fn(async () => ({
      ok: true,
      json: async () => ({ async_refresh: { status: 'finished' } }),
    }));
    vi.stubGlobal('fetch', poll);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const { result } = renderHook(() => useThread('p1', { onRootDeleted: () => {} }), {
      wrapper: wrapper(qc),
    });

    await waitFor(() => expect(result.current.isFetchingRemoteReplies).toBe(true));
    expect(contextRaw).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000);
    await waitFor(() => expect(result.current.isFetchingRemoteReplies).toBe(false));
    expect(String((poll.mock.calls[0] as unknown[])[0])).toBe(
      'https://home.example/api/v1_alpha/async_refreshes/r1',
    );
    // The refetch repeats the header; the same id is not polled again.
    await waitFor(() => expect(contextRaw).toHaveBeenCalledTimes(2));
    await vi.advanceTimersByTimeAsync(5000);
    expect(poll).toHaveBeenCalledTimes(1);

    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
});

describe('threadQueryOptions', () => {
  const clientWithContext = (header: string | null) =>
    ({
      v1: {
        statuses: {
          $select: () => ({
            fetch: async () => mainPost,
            context: {
              fetch: {
                $raw: async () => ({
                  data: { ancestors: [], descendants: [] },
                  headers: new Headers(header ? { 'Mastodon-Async-Refresh': header } : {}),
                }),
              },
            },
          }),
        },
      },
    }) as unknown as mastodon.rest.Client;

  const run = (options: ReturnType<typeof threadQueryOptions>) =>
    (options.queryFn as () => Promise<ThreadData>)();

  it('keys the query by thread id and returns the thread data', async () => {
    const options = threadQueryOptions(clientWithContext(null), 'p1');
    expect(options.queryKey).toEqual(['thread', 'p1']);
    await expect(run(options)).resolves.toEqual({
      mainPost,
      ancestors: [],
      descendants: [],
    });
  });

  it('hands the async-refresh header to the caller that wants it', async () => {
    const onRefreshHeader = vi.fn();
    await run(threadQueryOptions(clientWithContext('id="r1", retry=2'), 'p1', onRefreshHeader));
    expect(onRefreshHeader).toHaveBeenCalledWith('id="r1", retry=2');
  });
});
