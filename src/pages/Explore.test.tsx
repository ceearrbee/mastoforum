import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { mastodon } from 'masto';
import Explore from './Explore';

const api = vi.hoisted(() => ({
  trends: vi.fn(),
  followed: vi.fn(),
  follow: vi.fn(),
  unfollow: vi.fn(),
  select: vi.fn(),
  mode: 'member' as 'member' | 'guest' | 'none',
}));

vi.mock('../context/AuthContext', () => {
  const client = {
    v1: {
      trends: { tags: { list: api.trends } },
      followedTags: { list: api.followed },
      tags: { $select: api.select },
    },
  };
  return {
    useAuth: () => {
      if (api.mode === 'member') {
        return { client, readClient: client, credentials: { url: 'https://h.example', token: 't' }, isGuest: false };
      }
      // A guest reads through a token-less client but has no member client.
      return {
        client: null,
        readClient: api.mode === 'guest' ? client : null,
        credentials: null,
        isGuest: api.mode === 'guest',
      };
    },
  };
});

const day = (uses: string, accounts: string) => ({ day: '0', uses, accounts });
const tag = (name: string, history = [day('10', '4'), day('5', '2')], following?: boolean) =>
  ({ id: name, name, url: '', history, following }) as unknown as mastodon.v1.Tag;

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Explore />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...view, qc };
}

beforeEach(() => {
  vi.clearAllMocks();
  api.mode = 'member';
  api.trends.mockResolvedValue([tag('ttrpg', [day('1000', '40'), day('204', '48')]), tag('cats')]);
  api.followed.mockResolvedValue([tag('cats')]);
  api.follow.mockResolvedValue({});
  api.unfollow.mockResolvedValue({});
  api.select.mockReturnValue({ follow: api.follow, unfollow: api.unfollow });
});

describe('Explore', () => {
  it('asks for the maximum page of trending tags', async () => {
    renderPage();
    await screen.findByText('#ttrpg');
    expect(api.trends).toHaveBeenCalledWith({ limit: 20 });
  });

  it('lists each tag as a board link with usage counts', async () => {
    renderPage();
    const link = await screen.findByRole('link', { name: '#ttrpg' });
    expect(link).toHaveAttribute('href', '/board/ttrpg');
    expect(
      screen.getByText('1204 posts this week, 48 people on the busiest day'),
    ).toBeInTheDocument();
  });

  it('shows Follow for unfollowed tags and Unfollow for followed ones', async () => {
    renderPage();
    expect(await screen.findByRole('button', { name: 'Follow #ttrpg' })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Unfollow #cats' })).toBeInTheDocument(),
    );
  });

  it('follows a tag and refreshes the follow list', async () => {
    const { qc } = renderPage();
    const invalidate = vi.spyOn(qc, 'invalidateQueries');
    const button = await screen.findByRole('button', { name: 'Follow #ttrpg' });

    fireEvent.click(button);

    await waitFor(() => expect(api.follow).toHaveBeenCalled());
    expect(api.select).toHaveBeenCalledWith('ttrpg');
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['followedTags'] }),
    );
  });

  it('unfollows a followed tag', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Unfollow #cats' }));
    await waitFor(() => expect(api.unfollow).toHaveBeenCalled());
    expect(api.follow).not.toHaveBeenCalled();
  });

  it('falls back to the trend entry follow flag when the follow list fails', async () => {
    api.followed.mockRejectedValue(new Error('nope'));
    api.trends.mockResolvedValue([tag('ttrpg', [], true)]);
    renderPage();
    expect(await screen.findByRole('button', { name: 'Unfollow #ttrpg' })).toBeInTheDocument();
  });

  it('says so when nothing is trending', async () => {
    api.trends.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText(/Nothing is trending yet/)).toBeInTheDocument();
  });

  it('reports a failed load', async () => {
    api.trends.mockRejectedValue(new Error('boom'));
    renderPage();
    expect(await screen.findByText("Couldn't load trending tags")).toBeInTheDocument();
  });

  it('lists the tags for a guest without follow buttons', async () => {
    api.mode = 'guest';
    renderPage();
    expect(await screen.findByRole('link', { name: '#ttrpg' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Follow/ })).toBeNull();
    expect(api.followed).not.toHaveBeenCalled();
  });

  it('renders one h1 and asks signed-out visitors to sign in', () => {
    api.mode = 'none';
    const { container } = renderPage();
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(screen.getByText('Sign in to explore trending tags.')).toBeInTheDocument();
    expect(api.trends).not.toHaveBeenCalled();
  });

  it('renders the tags as an ordered list under a section heading', async () => {
    renderPage();
    const list = await screen.findByRole('list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('heading', { level: 2, name: 'Trending tags' })).toBeInTheDocument();
  });
});
