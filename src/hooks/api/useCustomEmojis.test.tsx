import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useCustomEmojis } from './useCustomEmojis';

const list = vi.fn(async () => [{ shortcode: 'blobcat' }] as mastodon.v1.CustomEmoji[]);
const client = { v1: { customEmojis: { list } } } as unknown as mastodon.rest.Client;

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ client, credentials: { url: 'https://home.example', token: 't' } }),
}));

describe('useCustomEmojis', () => {
  it('fetches once and shares the cache across consumers for an hour', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );

    const first = renderHook(() => useCustomEmojis(), { wrapper });
    await waitFor(() => expect(first.result.current.data).toHaveLength(1));
    first.unmount();

    const second = renderHook(() => useCustomEmojis(), { wrapper });
    expect(second.result.current.data?.[0].shortcode).toBe('blobcat');
    expect(list).toHaveBeenCalledTimes(1);

    const options = qc.getQueryCache().find({ queryKey: ['customEmojis'] })?.options as
      | { staleTime?: number; gcTime?: number }
      | undefined;
    expect(options?.staleTime).toBe(60 * 60_000);
    expect(options?.gcTime).toBe(60 * 60_000);
  });
});
