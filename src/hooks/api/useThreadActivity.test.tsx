import { describe, expect, it } from 'vitest';
import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useLastReply, useThreadActivity } from './useThreadActivity';
import type { ThreadData } from './useThread';

const status = (id: string, createdAt: string) =>
  ({ id, createdAt, account: { acct: `${id}@x` } }) as unknown as mastodon.v1.Status;

function setup(data?: Partial<ThreadData>) {
  const qc = new QueryClient();
  if (data) {
    qc.setQueryData<ThreadData>(['thread', 't1'], {
      mainPost: status('t1', '2024-01-01T00:00:00Z'),
      ancestors: [],
      descendants: [],
      ...data,
    });
  }
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return {
    lastReply: renderHook(() => useLastReply(), { wrapper }).result.current,
    activity: renderHook(() => useThreadActivity(), { wrapper }).result.current,
  };
}

describe('useLastReply', () => {
  it('returns the newest cached reply', () => {
    const { lastReply } = setup({
      descendants: [status('a', '2024-01-02T00:00:00Z'), status('b', '2024-01-05T00:00:00Z')],
    });
    expect(lastReply('t1')?.id).toBe('b');
  });

  it('is undefined for an uncached thread or one without replies', () => {
    expect(setup().lastReply('t1')).toBeUndefined();
    expect(setup({ descendants: [] }).lastReply('t1')).toBeUndefined();
  });
});

describe('useThreadActivity', () => {
  it('reports the same reply as epoch ms, so sort and display agree', () => {
    const { activity, lastReply } = setup({
      descendants: [status('a', '2024-01-02T00:00:00Z'), status('b', '2024-01-05T00:00:00Z')],
    });
    expect(activity('t1')).toBe(new Date(lastReply('t1')!.createdAt).getTime());
  });

  it('is undefined when nothing is cached', () => {
    expect(setup().activity('t1')).toBeUndefined();
  });
});
