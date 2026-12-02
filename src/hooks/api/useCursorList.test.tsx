import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useCursorList } from './useCursorList';

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);

const page = (ids: string[], nextMaxId?: string) => ({
  data: ids.map((id) => ({ id })),
  headers: new Headers(
    nextMaxId ? { link: `<https://x.test/api/v1/bookmarks?max_id=${nextMaxId}>; rel="next"` } : {},
  ),
});

describe('useCursorList', () => {
  it('pages by the Link header max_id and stops when it is absent', async () => {
    const fetchPage = vi
      .fn()
      .mockResolvedValueOnce(page(['900', '800'], '42'))
      .mockResolvedValueOnce(page(['700']));
    const { result } = renderHook(
      () => useCursorList<{ id: string }>({ queryKey: ['t'], fetchPage, pageSize: 2 }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.items).toHaveLength(2));
    expect(result.current.hasNextPage).toBe(true);
    await act(() => result.current.fetchNextPage());

    // The record cursor (42) is sent; the last item's id (800) is not.
    expect(fetchPage).toHaveBeenLastCalledWith({ limit: 2, maxId: '42' });
    await waitFor(() => expect(result.current.items.map((i) => i.id)).toEqual(['900', '800', '700']));
    expect(result.current.hasNextPage).toBe(false);
  });
});
