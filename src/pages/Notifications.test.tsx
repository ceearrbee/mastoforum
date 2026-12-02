import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { mastodon } from 'masto';
import Notifications from './Notifications';
import { getLocalMarker } from '../utils/markers';

const v1List = vi.fn();
const v2List = vi.fn();
const client = {
  v1: {
    notifications: { list: v1List },
    markers: { fetch: vi.fn().mockResolvedValue({}), create: vi.fn().mockResolvedValue({}) },
  },
  v2: { notifications: { list: v2List } },
} as unknown as mastodon.rest.Client;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ client, credentials: { url: 'https://home.example', token: 't' } }),
}));

const account = (id: string, displayName: string) => ({
  id,
  acct: id,
  username: id,
  displayName,
  avatar: '',
});

const grouped = {
  accounts: [account('ana', 'Ana'), account('ben', 'Ben')],
  statuses: [{ id: 's1', content: '<p>Dice night</p>', spoilerText: '' }],
  notificationGroups: [
    {
      groupKey: 'favourite-s1',
      type: 'favourite',
      notificationsCount: 5,
      mostRecentNotificationId: '300',
      pageMinId: '250',
      sampleAccountIds: ['ana', 'ben'],
      statusId: 's1',
      latestPageNotificationAt: new Date().toISOString(),
    },
    {
      groupKey: 'ungrouped-200',
      type: 'mention',
      notificationsCount: 1,
      mostRecentNotificationId: '200',
      pageMinId: '200',
      sampleAccountIds: ['ben'],
      statusId: 's1',
      latestPageNotificationAt: new Date().toISOString(),
    },
  ],
};

/** An IntersectionObserver the test drives by hand. */
class FakeObserver {
  static all: FakeObserver[] = [];
  elements = new Set<Element>();
  callback: (entries: Partial<IntersectionObserverEntry>[]) => void;
  constructor(callback: (entries: Partial<IntersectionObserverEntry>[]) => void) {
    this.callback = callback;
    FakeObserver.all.push(this);
  }
  observe(el: Element) {
    this.elements.add(el);
  }
  disconnect() {
    this.elements.clear();
  }
  show(...ids: string[]) {
    const entries = [...this.elements].map((target) => ({
      target,
      isIntersecting: ids.includes((target as HTMLElement).dataset.seenId ?? ''),
    }));
    act(() => this.callback(entries));
  }
}
const observer = () => FakeObserver.all.at(-1)!;

let instance = 0;
function setServer(version: string) {
  localStorage.setItem('masto_instance_config', JSON.stringify({ version, api_versions: { mastodon: 1 } }));
}

function renderPage(url = '/notifications') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>
        <Notifications />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  instance += 1;
  localStorage.clear();
  localStorage.setItem('mastoforum_active_instance', `https://page${instance}.example`);
  FakeObserver.all = [];
  vi.stubGlobal('IntersectionObserver', FakeObserver);
  v1List.mockReset().mockResolvedValue([]);
  v2List.mockReset().mockResolvedValue(grouped);
  setServer('4.4.1');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Notifications page', () => {
  it('shows a group as one row', async () => {
    renderPage();
    expect(await screen.findByText('Ana and 4 others')).toBeInTheDocument();
    expect(screen.getByText(/favourited your post/)).toBeInTheDocument();
    expect(screen.getByText('Ben')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('shows single rows from v1 on a server without grouping', async () => {
    setServer('0.0.0 (compatible; GoToSocial 0.19.1)');
    v1List.mockResolvedValue([
      {
        id: '9',
        type: 'favourite',
        account: account('ana', 'Ana'),
        status: { id: 's1', content: '<p>Hi</p>', spoilerText: '' },
        createdAt: new Date().toISOString(),
      },
    ]);
    renderPage();
    expect(await screen.findByText('Ana')).toBeInTheDocument();
    expect(screen.getByText(/favourited your post/)).toBeInTheDocument();
    expect(v2List).not.toHaveBeenCalled();
  });

  it('asks the server for one type when a filter is chosen', async () => {
    renderPage();
    await screen.findByText('Ana and 4 others');
    fireEvent.click(screen.getByRole('button', { name: 'Mentions' }));
    await waitFor(() => expect(v2List.mock.calls.at(-1)?.[0].types).toEqual(['mention']));
    expect(screen.getByRole('button', { name: 'Mentions' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('opens on the filter named in the URL', async () => {
    renderPage('/notifications?type=other');
    await waitFor(() => expect(v2List).toHaveBeenCalled());
    expect(v2List.mock.calls[0][0].excludeTypes).toContain('mention');
  });
});

describe('Notifications read marker', () => {
  it('does not mark anything read just by loading', async () => {
    renderPage();
    await screen.findByText('Ana and 4 others');
    expect(getLocalMarker('notifications')).toBeUndefined();
  });

  it('advances to the newest row that scrolls into view, and never backwards', async () => {
    renderPage();
    await screen.findByText('Ana and 4 others');

    observer().show('200');
    expect(getLocalMarker('notifications')).toBe('200');

    observer().show('300', '200');
    expect(getLocalMarker('notifications')).toBe('300');

    observer().show('200');
    expect(getLocalMarker('notifications')).toBe('300');
  });

  it('leaves rows that are not on screen unread', async () => {
    renderPage();
    await screen.findByText('Ana and 4 others');
    observer().show();
    expect(getLocalMarker('notifications')).toBeUndefined();
  });

  it('waits for the tab to become visible', async () => {
    renderPage();
    await screen.findByText('Ana and 4 others');
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');

    observer().show('300');
    expect(getLocalMarker('notifications')).toBeUndefined();

    visibility.mockReturnValue('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(getLocalMarker('notifications')).toBe('300');
    visibility.mockRestore();
  });

  it('does not move the marker from a filtered view', async () => {
    renderPage('/notifications?type=mentions');
    await screen.findByText('Ben');
    expect(FakeObserver.all).toHaveLength(0);
    expect(getLocalMarker('notifications')).toBeUndefined();
  });
});
