import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { mastodon } from 'masto';
import LeftRail from './LeftRail';
import { markThreadSeen } from '../utils/readState';
import { getWatchedThreads, watchThread } from '../utils/watchedThreads';

const auth = vi.hoisted(() => ({ client: undefined as unknown }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ client: auth.client, credentials: { url: 'https://home.example', token: 't' } }),
}));

// By default there is no client, so no queries run; tests seed the cache the rail reads.
function renderRail(seed: (qc: QueryClient) => void = () => {}, path = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  seed(qc);
  const { container } = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <LeftRail />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { qc, container };
}

beforeEach(() => {
  localStorage.clear();
  auth.client = undefined;
});

describe('LeftRail', () => {
  it('links to the muted accounts page', () => {
    renderRail();
    expect(screen.getByRole('link', { name: 'Muted accounts' })).toHaveAttribute('href', '/mutes');
  });

  it('links to the explore page', () => {
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <LeftRail />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByRole('link', { name: 'Explore' })).toHaveAttribute('href', '/explore');
  });
});

describe('LeftRail unread counts', () => {
  it.each([
    ['Messages', 3],
    ['Notifications', 5],
  ])('badges the %s link with its unread count', (name, count) => {
    renderRail((qc) => {
      qc.setQueryData(['conversationUnreadCount'], 3);
      qc.setQueryData(['notificationCount'], 5);
    });

    const link = screen.getByRole('link', { name: `${name}, ${count} unread` });
    expect(within(link).getByText(String(count))).toBeInTheDocument();
    expect(link.querySelector('.cds--badge-indicator')).not.toBeNull();
  });

  it('shows no badges when nothing is unread', () => {
    const { container } = renderRail((qc) => {
      qc.setQueryData(['conversationUnreadCount'], 0);
      qc.setQueryData(['notificationCount'], 0);
    });

    expect(screen.getByRole('link', { name: 'Messages' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Notifications' })).toBeInTheDocument();
    expect(container.querySelector('.cds--badge-indicator')).toBeNull();
  });
});

const thread = (id: string, title: string, replyIds: string[]) => ({
  mainPost: { id, spoilerText: title, content: '', repliesCount: replyIds.length },
  ancestors: [],
  descendants: replyIds.map((replyId) => ({ id: replyId })),
});

const section = (heading: string) =>
  screen.getByRole('heading', { name: heading }).closest('section') as HTMLElement;

describe('LeftRail watching section', () => {
  it('hints how to watch a thread when none are watched', () => {
    renderRail();
    expect(within(section('Watching')).getByText(/watch a thread/i)).toBeInTheDocument();
  });

  it('lists watched threads with titles and unread counts from stored seen ids', () => {
    watchThread('w1');
    watchThread('w2');
    markThreadSeen('w1', 3, ['r1']);
    markThreadSeen('w2', 1, ['x1']);
    renderRail((qc) => {
      qc.setQueryData(['thread', 'w1'], thread('w1', 'Dragon hunt', ['r1', 'r2', 'r3']));
      qc.setQueryData(['thread', 'w2'], thread('w2', 'Tavern talk', ['x1']));
    });

    const watching = within(section('Watching'));
    const dragon = watching.getByRole('link', { name: /Dragon hunt/ });
    expect(dragon).toHaveAttribute('href', '/thread/w1');
    expect(dragon).toHaveAccessibleName('Dragon hunt 2 unread');
    // Fully read: no badge.
    expect(watching.getByRole('link', { name: 'Tavern talk' })).toBeInTheDocument();
  });

  it('stops watching from the rail', () => {
    watchThread('w1');
    renderRail((qc) => qc.setQueryData(['thread', 'w1'], thread('w1', 'Dragon hunt', [])));

    fireEvent.click(screen.getByRole('button', { name: /stop watching dragon hunt/i }));

    expect(getWatchedThreads()).toEqual([]);
    expect(screen.queryByRole('link', { name: /Dragon hunt/ })).toBeNull();
  });

  it('does not fetch the thread whose page is open', async () => {
    const select = vi.fn((id: string) => ({
      fetch: async () => ({ id, spoilerText: `Title ${id}`, content: '', repliesCount: 0 }),
      context: {
        fetch: {
          $raw: async () => ({ data: { ancestors: [], descendants: [] }, headers: new Headers() }),
        },
      },
    }));
    auth.client = { v1: { statuses: { $select: select } } };
    watchThread('w1', 'One');
    watchThread('w2', 'Two');

    renderRail(() => {}, '/thread/w1');

    await screen.findByRole('link', { name: 'Title w2' });
    expect(select.mock.calls.map(([id]) => id)).toEqual(['w2']);
  });

  it('shows the first 10 and offers the rest behind Show all, with stored titles', () => {
    for (let i = 0; i < 12; i++) watchThread(`t${i}`, `Topic ${i}`);
    renderRail();

    const watching = within(section('Watching'));
    expect(watching.getAllByRole('link')).toHaveLength(10);
    fireEvent.click(watching.getByRole('button', { name: 'Show all (12)' }));
    expect(watching.getAllByRole('link')).toHaveLength(12);
    expect(watching.getByRole('link', { name: 'Topic 0' })).toBeInTheDocument();
    expect(watching.getByRole('link', { name: 'Topic 1' })).toBeInTheDocument();
    expect(watching.queryByText('Loading…')).toBeNull();
    fireEvent.click(watching.getByRole('button', { name: 'Show fewer' }));
    expect(watching.getAllByRole('link')).toHaveLength(10);
  });
});

const tag = (name: string) => ({ name, url: '' }) as unknown as mastodon.v1.Tag;
const featured = (id: string, name: string) => ({ id, name }) as unknown as mastodon.v1.FeaturedTag;
const boardLinks = (el: HTMLElement) =>
  within(el)
    .getAllByRole('link')
    .map((a) => a.getAttribute('href'));

describe('LeftRail board sections', () => {
  it('lists pinned boards first and leaves them out of followed tags', () => {
    renderRail((qc) => {
      qc.setQueryData(['followedTags'], [tag('dnd'), tag('books'), tag('art')]);
      qc.setQueryData(['featuredTags'], [featured('f1', 'Books')]);
    });

    expect(boardLinks(section('Pinned boards'))).toEqual(['/board/Books']);
    expect(boardLinks(section('Followed tags'))).toEqual(['/board/dnd', '/board/art']);
    const headings = screen.getAllByRole('heading').map((h) => h.textContent);
    expect(headings.indexOf('Pinned boards')).toBeLessThan(headings.indexOf('Followed tags'));
  });

  it('omits the pinned section when nothing is pinned', () => {
    renderRail((qc) => qc.setQueryData(['followedTags'], [tag('dnd')]));
    expect(screen.queryByRole('heading', { name: 'Pinned boards' })).toBeNull();
    expect(boardLinks(section('Followed tags'))).toEqual(['/board/dnd']);
  });

  it('caps followed tags at 10 behind a Show all toggle', () => {
    renderRail((qc) =>
      qc.setQueryData(
        ['followedTags'],
        Array.from({ length: 12 }, (_, i) => tag(`tag${i}`)),
      ),
    );

    const followed = within(section('Followed tags'));
    expect(followed.getAllByRole('link')).toHaveLength(10);
    const toggle = followed.getByRole('button', { name: 'Show all (12)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggle);
    expect(followed.getAllByRole('link')).toHaveLength(12);
    expect(followed.getByRole('button', { name: 'Show fewer' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('has no toggle at 10 or fewer tags', () => {
    renderRail((qc) =>
      qc.setQueryData(
        ['followedTags'],
        Array.from({ length: 10 }, (_, i) => tag(`tag${i}`)),
      ),
    );
    expect(within(section('Followed tags')).queryByRole('button')).toBeNull();
  });
});
