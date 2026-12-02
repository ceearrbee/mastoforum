import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { filterByKey } from '../../utils/notifications';
import { fetchNotificationsPage, useNotificationsList } from './useNotificationsList';

const v1List = vi.fn();
const v2List = vi.fn();
const client = {
  v1: { notifications: { list: v1List } },
  v2: { notifications: { list: v2List } },
} as unknown as mastodon.rest.Client;

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ client, credentials: { url: 'https://home.example', token: 't' } }),
}));

const account = { id: 'a', acct: 'ana', username: 'ana', displayName: 'Ana' };
const v2Page = {
  accounts: [account],
  statuses: [],
  notificationGroups: [
    {
      groupKey: 'follow-x',
      type: 'follow',
      notificationsCount: 3,
      mostRecentNotificationId: '30',
      pageMinId: '20',
      sampleAccountIds: ['a'],
    },
  ],
};

let queryClient: QueryClient;
let instance = 0;
const setServer = (version: string) =>
  localStorage.setItem('masto_instance_config', JSON.stringify({ version, api_versions: { mastodon: 1 } }));

beforeEach(() => {
  instance += 1;
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  localStorage.clear();
  localStorage.setItem('mastoforum_active_instance', `https://n${instance}.example`);
  v1List.mockReset().mockResolvedValue([]);
  v2List.mockReset().mockResolvedValue(v2Page);
});

const all = filterByKey('all');

describe('fetchNotificationsPage', () => {
  it('asks v2 for favourite, reblog and follow groups when grouped', async () => {
    const page = await fetchNotificationsPage(client, filterByKey('mentions'), true, '99');
    expect(v1List).not.toHaveBeenCalled();
    expect(v2List).toHaveBeenCalledWith({
      limit: 40,
      maxId: '99',
      types: ['mention'],
      excludeTypes: undefined,
      groupedTypes: ['favourite', 'reblog', 'follow'],
    });
    expect(page.rows).toHaveLength(1);
    expect(page.rows[0]).toMatchObject({ count: 3, latestId: '30' });
    expect(page.cursor).toBe('20');
  });

  it('sends excludeTypes for the Other filter', async () => {
    await fetchNotificationsPage(client, filterByKey('other'), true);
    expect(v2List.mock.calls[0][0].excludeTypes).toEqual(['mention', 'favourite', 'reblog', 'follow']);
  });

  it('uses the flat v1 list when not grouped and pages by the last id', async () => {
    v1List.mockResolvedValue([
      { id: '9', type: 'favourite', account, status: null, createdAt: '2026-01-01T00:00:00Z' },
      { id: '8', type: 'mention', account, status: null, createdAt: '2026-01-01T00:00:00Z' },
    ]);
    const page = await fetchNotificationsPage(client, filterByKey('follows'), false);
    expect(v2List).not.toHaveBeenCalled();
    expect(v1List).toHaveBeenCalledWith({
      limit: 40,
      maxId: undefined,
      types: ['follow'],
      excludeTypes: undefined,
    });
    expect(page.rows.map((r) => r.key)).toEqual(['9', '8']);
    expect(page.cursor).toBe('8');
  });

  it('falls back to v1 when the server has no v2 endpoint, and stops asking v2', async () => {
    localStorage.setItem('mastoforum_active_instance', 'https://missing-v2.example');
    v2List.mockRejectedValue(Object.assign(new Error('Not found'), { statusCode: 404 }));
    v1List.mockResolvedValue([{ id: '5', type: 'follow', account, createdAt: '2026-01-01T00:00:00Z' }]);

    const page = await fetchNotificationsPage(client, all, true);
    expect(page.rows.map((r) => r.key)).toEqual(['5']);

    setServer('4.4.0');
    const { result } = renderHook(() => useNotificationsList(all), { wrapper });
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(v2List).toHaveBeenCalledTimes(1);
  });

  it('does not hide other v2 failures behind v1', async () => {
    v2List.mockRejectedValue(Object.assign(new Error('Server error'), { statusCode: 500 }));
    await expect(fetchNotificationsPage(client, all, true)).rejects.toThrow('Server error');
    expect(v1List).not.toHaveBeenCalled();
  });
});

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

describe('useNotificationsList version selection', () => {
  it('reads v2 groups on Mastodon 4.3+', async () => {
    setServer('4.3.2');
    const { result } = renderHook(() => useNotificationsList(all), { wrapper });
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(v2List).toHaveBeenCalledTimes(1);
    expect(v1List).not.toHaveBeenCalled();
    expect(result.current.items[0].count).toBe(3);
  });

  it('reads v1 on Mastodon 4.2', async () => {
    setServer('4.2.9');
    const { result } = renderHook(() => useNotificationsList(all), { wrapper });
    await waitFor(() => expect(v1List).toHaveBeenCalledTimes(1));
    expect(v2List).not.toHaveBeenCalled();
    expect(result.current.items).toEqual([]);
  });

  it('reads v1 on GoToSocial even though it reports api_versions', async () => {
    setServer('0.0.0 (compatible; GoToSocial 0.19.1)');
    renderHook(() => useNotificationsList(all), { wrapper });
    await waitFor(() => expect(v1List).toHaveBeenCalledTimes(1));
    expect(v2List).not.toHaveBeenCalled();
  });

  it('reads v1 when the stored config has no version', async () => {
    renderHook(() => useNotificationsList(all), { wrapper });
    await waitFor(() => expect(v1List).toHaveBeenCalledTimes(1));
    expect(v2List).not.toHaveBeenCalled();
  });
});
