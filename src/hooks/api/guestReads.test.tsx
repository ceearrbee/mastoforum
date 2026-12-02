import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useBoardTimeline } from './useBoardTimeline';
import { useFeedTimeline } from './useFeedTimeline';
import { useTagInfo } from './useTagInfo';
import { useThread } from './useThread';
import { useTrends } from './useTrends';

const status = (id: string, inReplyToId: string | null = null) =>
  ({ id, inReplyToId, createdAt: '2026-01-01T00:00:00Z' }) as unknown as mastodon.v1.Status;

const calls = vi.hoisted(() => ({ names: [] as string[] }));
const track = (name: string, value: unknown) =>
  vi.fn(async () => {
    calls.names.push(name);
    return value;
  });

// A guest's read client: public endpoints only. Anything else is absent, so a call throws.
const readClient = {
  v1: {
    timelines: {
      tag: { $select: () => ({ list: track('tag', [status('t1'), status('t2', 't1')]) }) },
      public: { list: track('public', [status('l1')]) },
    },
    tags: { $select: () => ({ fetch: track('tagInfo', { name: 'dnd' }) }) },
    trends: {
      tags: { list: track('trends.tags', []) },
      statuses: { list: track('trends.statuses', []) },
      links: { list: track('trends.links', []) },
    },
    statuses: {
      $select: () => ({
        fetch: track('status', status('p1')),
        context: { fetch: { $raw: track('context', { data: { ancestors: [], descendants: [] }, headers: new Headers() }) } },
      }),
    },
  },
} as unknown as mastodon.rest.Client;

const auth = vi.hoisted(() => ({
  value: {} as Record<string, unknown>,
}));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth.value }));

const asGuest = () => {
  auth.value = { client: null, readClient, credentials: null, guestInstance: 'https://guest.example', isGuest: true };
};

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
}

beforeEach(() => {
  calls.names.length = 0;
  asGuest();
});

describe('public reads work for a guest (no authenticated client)', () => {
  it('loads a board and drops replies', async () => {
    const { result } = renderHook(() => useBoardTimeline('dnd'), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.items.map((p) => p.id)).toEqual(['t1']));
  });

  it('loads the local and federated timelines', async () => {
    for (const source of ['local', 'federated'] as const) {
      calls.names.length = 0;
      const { result } = renderHook(() => useFeedTimeline(source), { wrapper: wrapper() });
      await waitFor(() => expect(result.current.items).toHaveLength(1));
      expect(calls.names).toEqual(['public']);
    }
  });

  it('never asks for the home timeline', async () => {
    const { result } = renderHook(() => useFeedTimeline('home'), { wrapper: wrapper() });
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.items).toEqual([]);
    expect(calls.names).toEqual([]);
  });

  it('loads tag details and trends', async () => {
    const tag = renderHook(() => useTagInfo('dnd'), { wrapper: wrapper() });
    const trends = renderHook(() => useTrends(), { wrapper: wrapper() });
    await waitFor(() => expect(tag.result.current.data).toEqual({ name: 'dnd' }));
    await waitFor(() => expect(trends.result.current.links.isSuccess).toBe(true));
    expect(calls.names).toEqual(expect.arrayContaining(['tagInfo', 'trends.tags', 'trends.statuses', 'trends.links']));
  });

  it('fetches only the trend kinds a side column asks for', async () => {
    const { result } = renderHook(() => useTrends(['tags']), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.tags.isSuccess).toBe(true));
    expect(calls.names).toEqual(['trends.tags']);
  });

  it('loads a thread through the read client', async () => {
    const { result } = renderHook(() => useThread('p1', { onRootDeleted: () => {} }), {
      wrapper: wrapper(),
    });
    await waitFor(() => expect(result.current.threadData?.mainPost.id).toBe('p1'));
    expect(calls.names).toEqual(expect.arrayContaining(['status', 'context']));
  });
});

describe('with no client at all', () => {
  it('fetches nothing', async () => {
    auth.value = { client: null, readClient: null, credentials: null, guestInstance: null, isGuest: false };
    const board = renderHook(() => useBoardTimeline('dnd'), { wrapper: wrapper() });
    const thread = renderHook(() => useThread('p1', { onRootDeleted: () => {} }), { wrapper: wrapper() });
    await new Promise((r) => setTimeout(r, 20));
    expect(board.result.current.items).toEqual([]);
    expect(thread.result.current.threadData).toBeUndefined();
    expect(calls.names).toEqual([]);
  });
});
