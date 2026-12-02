import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useWatchedThreads } from './useWatchedThreads';
import { markThreadSeen } from '../../utils/readState';
import { watchThread } from '../../utils/watchedThreads';

const credentials = { url: 'https://home.example', token: 't' };
const auth = vi.hoisted(() => ({ client: undefined as unknown }));
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ client: auth.client, credentials }),
}));

const status = (id: string, spoilerText = '') =>
  ({
    id,
    spoilerText,
    content: `<p>Body ${id}</p>`,
    repliesCount: 2,
    createdAt: '2026-01-01T00:00:00Z',
  }) as unknown as mastodon.v1.Status;

/** A client whose statuses/:id and context fetches are counted per thread id. */
function fakeClient(options: { failIds?: string[] } = {}) {
  const fetched: string[] = [];
  const client = {
    v1: {
      statuses: {
        $select: (id: string) => ({
          fetch: async () => {
            fetched.push(id);
            if (options.failIds?.includes(id)) throw new Error('404');
            return status(id, `Title ${id}`);
          },
          context: {
            fetch: {
              $raw: async () => ({
                data: { ancestors: [], descendants: [status(`${id}-r1`), status(`${id}-r2`)] },
                headers: new Headers(),
              }),
            },
          },
        }),
      },
    },
  };
  return { client: client as unknown as mastodon.rest.Client, fetched };
}

function setup(openId?: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { qc, ...renderHook(() => useWatchedThreads(openId), { wrapper }) };
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  focusManager.setFocused(undefined);
  vi.useRealTimers();
});

describe('useWatchedThreads', () => {
  it('lists watched threads newest first with a title and unread count', async () => {
    const { client } = fakeClient();
    auth.client = client;
    watchThread('a');
    watchThread('b');
    // Thread b was read up to its first reply, so one is unread.
    markThreadSeen('b', 2, ['b-r1']);

    const { result } = setup();
    await waitFor(() => expect(result.current.every((t) => t.unread !== null)).toBe(true));

    expect(result.current.map((t) => t.id)).toEqual(['b', 'a']);
    expect(result.current.map((t) => t.title)).toEqual(['Title b', 'Title a']);
    expect(result.current.map((t) => t.unread)).toEqual([1, 2]);
  });

  it('shows a placeholder while loading and flags a thread that fails to load', async () => {
    const { client } = fakeClient({ failIds: ['gone'] });
    auth.client = client;
    watchThread('gone');

    const { result } = setup();
    expect(result.current[0]).toMatchObject({ id: 'gone', title: 'Loading…', unread: null });

    await waitFor(() => expect(result.current[0].isError).toBe(true));
    expect(result.current[0]).toMatchObject({ title: 'Thread unavailable', unread: null });
  });

  it('refreshes only the first 10 watched threads', async () => {
    const { client, fetched } = fakeClient();
    auth.client = client;
    for (let i = 0; i < 12; i++) watchThread(`t${i}`);

    const { result } = setup();
    await waitFor(() => expect(fetched).toHaveLength(10));

    expect(result.current).toHaveLength(12);
    expect(fetched).not.toContain('t1');
    expect(fetched).not.toContain('t0');
    expect(fetched).toContain('t11');
  });

  it('shows the stored title, with no unread count, past the refreshed 10', async () => {
    const { client, fetched } = fakeClient();
    auth.client = client;
    for (let i = 0; i < 12; i++) watchThread(`t${i}`, `Stored t${i}`);

    const { result } = setup();
    await waitFor(() => expect(fetched).toHaveLength(10));

    const past = result.current.filter((t) => t.id === 't0' || t.id === 't1');
    expect(past.map((t) => t.title)).toEqual(['Stored t1', 'Stored t0']);
    expect(past.every((t) => t.unread === null && !t.isError)).toBe(true);
  });

  it('uses the stored title until the fetched one arrives', async () => {
    const { client } = fakeClient();
    auth.client = client;
    watchThread('a', 'Stored a');

    const { result } = setup();
    expect(result.current[0].title).toBe('Stored a');
    await waitFor(() => expect(result.current[0].title).toBe('Title a'));
  });

  it('does not fetch the thread that is open, so the thread page owns that query', async () => {
    const { client, fetched } = fakeClient();
    auth.client = client;
    watchThread('a');
    watchThread('b');

    const { result } = setup('b');
    await waitFor(() => expect(fetched).toContain('a'));

    expect(fetched).not.toContain('b');
    expect(result.current.map((t) => t.id)).toEqual(['b', 'a']);
  });

  it('reads the open thread from the cache the thread page filled', async () => {
    const { client, fetched } = fakeClient();
    auth.client = client;
    watchThread('b');

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(['thread', 'b'], {
      mainPost: status('b', 'Open title'),
      ancestors: [],
      descendants: [],
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useWatchedThreads('b'), { wrapper });

    expect(result.current[0]).toMatchObject({ title: 'Open title', unread: 2 });
    expect(fetched).toEqual([]);
  });

  it('refetches every 5 minutes while the tab is visible and the rail is mounted', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { client, fetched } = fakeClient();
    auth.client = client;
    watchThread('a');

    const { unmount } = setup();
    await waitFor(() => expect(fetched).toHaveLength(1));

    await vi.advanceTimersByTimeAsync(4 * 60_000);
    expect(fetched).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(60_000);
    await waitFor(() => expect(fetched).toHaveLength(2));

    unmount();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(fetched).toHaveLength(2);
  });

  it('skips the interval refetch while the tab is hidden', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { client, fetched } = fakeClient();
    auth.client = client;
    watchThread('a');

    setup();
    await waitFor(() => expect(fetched).toHaveLength(1));

    focusManager.setFocused(false);
    await vi.advanceTimersByTimeAsync(11 * 60_000);
    expect(fetched).toHaveLength(1);
  });
});
