import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useBoardPin } from './useBoardPin';

const api = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  remove: vi.fn(),
  select: vi.fn(),
}));
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    client: {
      v1: {
        featuredTags: { list: api.list, create: api.create, $select: api.select },
      },
    } as unknown as mastodon.rest.Client,
    credentials: { url: 'https://home.example', token: 't' },
  }),
}));

const featured = (id: string, name: string) => ({ id, name }) as mastodon.v1.FeaturedTag;

function setup(tag: string, onError?: (err: unknown) => void) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(qc, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { invalidate, ...renderHook(() => useBoardPin(tag, { onError }), { wrapper }) };
}

beforeEach(() => {
  api.list.mockReset().mockResolvedValue([featured('f1', 'Books')]);
  api.create.mockReset().mockResolvedValue(featured('f2', 'dnd'));
  api.remove.mockReset().mockResolvedValue(undefined);
  api.select.mockReset().mockImplementation(() => ({ remove: api.remove }));
});

describe('useBoardPin', () => {
  it('is unavailable until the featured list loads, and when it fails', async () => {
    api.list.mockRejectedValue(new Error('404'));
    const { result } = setup('dnd');
    expect(result.current.available).toBe(false);
    await waitFor(() => expect(api.list).toHaveBeenCalled());
    expect(result.current.available).toBe(false);
  });

  it('matches the featured tag case-insensitively', async () => {
    const { result } = setup('books');
    await waitFor(() => expect(result.current.available).toBe(true));
    expect(result.current.pinned).toBe(true);
  });

  it('features an unpinned tag and refreshes the featured list and tag info', async () => {
    const { result, invalidate } = setup('dnd');
    await waitFor(() => expect(result.current.available).toBe(true));
    expect(result.current.pinned).toBe(false);

    act(() => result.current.toggle());

    await waitFor(() => expect(api.create).toHaveBeenCalledWith({ name: 'dnd' }));
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['featuredTags'] }),
    );
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['tagInfo', 'dnd'] });
  });

  it('un-features a pinned tag by its featured-tag id', async () => {
    const { result, invalidate } = setup('Books');
    await waitFor(() => expect(result.current.pinned).toBe(true));

    act(() => result.current.toggle());

    await waitFor(() => expect(api.remove).toHaveBeenCalledTimes(1));
    expect(api.select).toHaveBeenCalledWith('f1');
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['featuredTags'] }),
    );
  });

  it('reports a failed request through onError and leaves the list alone', async () => {
    api.create.mockRejectedValue(new Error('Validation failed: too many tags'));
    const onError = vi.fn();
    const { result, invalidate } = setup('dnd', onError);
    await waitFor(() => expect(result.current.available).toBe(true));

    act(() => result.current.toggle());

    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ['featuredTags'] });
  });
});

describe('useBoardPin pending state', () => {
  it('stays pending until the featured list has refetched', async () => {
    const { result } = setup('dnd');
    await waitFor(() => expect(result.current.available).toBe(true));

    let finishRefetch: (tags: mastodon.v1.FeaturedTag[]) => void = () => {};
    api.list.mockReturnValueOnce(
      new Promise<mastodon.v1.FeaturedTag[]>((resolve) => (finishRefetch = resolve)),
    );
    act(() => result.current.toggle());

    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(2));
    expect(result.current.isPending).toBe(true);
    expect(result.current.pinned).toBe(false);

    await act(async () => finishRefetch([featured('f2', 'dnd')]));
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.pinned).toBe(true);
  });
});

describe('useBoardPin limit', () => {
  const many = (n: number) =>
    Array.from({ length: n }, (_, i) => featured(`f${i}`, `tag${i}`));

  it('is at the limit with 10 pinned boards and this one not among them', async () => {
    api.list.mockResolvedValue(many(10));
    const { result } = setup('dnd');
    await waitFor(() => expect(result.current.available).toBe(true));
    expect(result.current.atLimit).toBe(true);
  });

  it('can still unpin a board while at the limit', async () => {
    api.list.mockResolvedValue(many(10));
    const { result } = setup('tag3');
    await waitFor(() => expect(result.current.available).toBe(true));
    expect(result.current.pinned).toBe(true);
    expect(result.current.atLimit).toBe(false);
  });

  it('is below the limit with 9 pinned boards', async () => {
    api.list.mockResolvedValue(many(9));
    const { result } = setup('dnd');
    await waitFor(() => expect(result.current.available).toBe(true));
    expect(result.current.atLimit).toBe(false);
  });
});
