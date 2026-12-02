import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { getLocalMarker, saveLocalMarker } from '../../utils/markers';
import { useMarker } from './useMarker';

const fetchMarkers = vi.fn();
const createMarker = vi.fn();
const client = {
  v1: { markers: { fetch: fetchMarkers, create: createMarker } },
} as unknown as mastodon.rest.Client;

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ client, credentials: { url: 'https://home.example', token: 't' } }),
}));

let instance = 0;

function setup(timeline: 'home' | 'notifications' = 'home') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { qc, ...renderHook(() => useMarker(timeline), { wrapper }) };
}

beforeEach(() => {
  instance += 1;
  localStorage.setItem('mastoforum_active_instance', `https://i${instance}.example`);
  fetchMarkers.mockReset().mockResolvedValue({});
  createMarker.mockReset().mockResolvedValue({});
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe('useMarker', () => {
  it('is not ready until the server answers, then reports the newer of server and local', async () => {
    saveLocalMarker('home', '30');
    fetchMarkers.mockResolvedValue({ home: { lastReadId: '120' } });
    const { result } = setup();
    expect(result.current.ready).toBe(false);
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.lastReadId).toBe('120');
    expect(fetchMarkers).toHaveBeenCalledWith({ timeline: ['home'] });
  });

  it('saves locally at once and writes to the server once, after the delay', async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.ready).toBe(true));

    act(() => {
      result.current.advance('10');
      result.current.advance('12');
    });
    expect(getLocalMarker('home')).toBe('12');
    expect(createMarker).not.toHaveBeenCalled();

    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(createMarker).toHaveBeenCalledTimes(1);
    expect(createMarker).toHaveBeenCalledWith({ home: { lastReadId: '12' } });
  });

  it('does not move the marker backwards, locally or on the server', async () => {
    fetchMarkers.mockResolvedValue({ home: { lastReadId: '50' } });
    saveLocalMarker('home', '60');
    const { result } = setup();
    await waitFor(() => expect(result.current.ready).toBe(true));

    act(() => result.current.advance('40'));
    await act(() => vi.advanceTimersByTimeAsync(5000));

    expect(createMarker).not.toHaveBeenCalled();
    expect(getLocalMarker('home')).toBe('60');
    expect(result.current.lastReadId).toBe('60');
  });

  it('falls back to the local marker when the server has no markers API', async () => {
    fetchMarkers.mockRejectedValue(Object.assign(new Error('Not Found'), { statusCode: 404 }));
    const { result } = setup();
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.lastReadId).toBeUndefined();

    act(() => result.current.advance('7'));
    await act(() => vi.advanceTimersByTimeAsync(5000));

    expect(createMarker).not.toHaveBeenCalled();
    expect(result.current.lastReadId).toBe('7');
  });

  it('stays ready on a network failure and keeps the local position', async () => {
    fetchMarkers.mockRejectedValue(new Error('offline'));
    saveLocalMarker('home', '9');
    const { result } = setup();
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.lastReadId).toBe('9');
  });

  it('sends a queued write when the page unmounts', async () => {
    const { result, unmount } = setup();
    await waitFor(() => expect(result.current.ready).toBe(true));
    act(() => result.current.advance('15'));
    unmount();
    await waitFor(() => expect(createMarker).toHaveBeenCalledWith({ home: { lastReadId: '15' } }));
  });

  it('recounts the notification badge when the notifications marker moves', async () => {
    const { result, qc } = setup('notifications');
    await waitFor(() => expect(result.current.ready).toBe(true));
    qc.setQueryData(['notificationCount'], 4);

    act(() => result.current.advance('88'));
    expect(qc.getQueryState(['notificationCount'])?.isInvalidated).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(createMarker).toHaveBeenCalledWith({ notifications: { lastReadId: '88' } });
  });
});
