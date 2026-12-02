import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { mastodon } from 'masto';
import FollowedTags from './FollowedTags';

const api = vi.hoisted(() => ({
  list: vi.fn(),
  featuredList: vi.fn(),
  pin: vi.fn(),
  unpin: vi.fn(),
  unfollow: vi.fn(),
  tagSelect: vi.fn(),
  signedIn: true,
}));

vi.mock('../context/AuthContext', () => {
  const client = {
    v1: {
      followedTags: { list: { $raw: api.list } },
      featuredTags: {
        list: api.featuredList,
        create: api.pin,
        $select: (id: string) => ({ remove: () => api.unpin(id) }),
      },
      tags: {
        $select: (name: string) => {
          api.tagSelect(name);
          return { unfollow: api.unfollow };
        },
      },
    },
  };
  return {
    useAuth: () =>
      api.signedIn
        ? { client, credentials: { url: 'https://home.example', token: 't' } }
        : { client: undefined, credentials: null },
  };
});

const tag = (name: string) => ({ name, url: `https://home.example/tags/${name}` }) as mastodon.v1.Tag;
const featured = (id: string, name: string) =>
  ({ id, name, url: '', statusesCount: 0 }) as mastodon.v1.FeaturedTag;

const page = (data: mastodon.v1.Tag[], link?: string) => ({
  data,
  headers: new Headers(link ? { link } : {}),
});

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <FollowedTags />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...view, qc };
}

beforeEach(() => {
  vi.clearAllMocks();
  api.signedIn = true;
  api.list.mockResolvedValue(page([]));
  api.featuredList.mockResolvedValue([]);
  api.pin.mockResolvedValue(featured('f9', 'x'));
  api.unpin.mockResolvedValue(undefined);
  api.unfollow.mockResolvedValue({});
});

describe('FollowedTags page', () => {
  it('renders one h1 and a sign-in prompt when signed out', () => {
    api.signedIn = false;
    const { container } = renderPage();
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(screen.getByText('Sign in to manage followed tags.')).toBeInTheDocument();
    expect(api.list).not.toHaveBeenCalled();
  });

  it('lists followed tags as links to their boards', async () => {
    api.list.mockResolvedValue(page([tag('ttrpg'), tag('fediverse')]));
    const { container } = renderPage();

    const link = await screen.findByRole('link', { name: '#ttrpg' });
    expect(link).toHaveAttribute('href', '/board/ttrpg');
    expect(screen.getByRole('link', { name: '#fediverse' })).toBeInTheDocument();
    expect(container.querySelectorAll('h1')).toHaveLength(1);
  });

  it('shows an empty message when no tag is followed', async () => {
    renderPage();
    expect(await screen.findByText('You are not following any tags.')).toBeInTheDocument();
  });

  it('unfollows a tag and refreshes both followed-tag caches', async () => {
    api.list
      .mockResolvedValueOnce(page([tag('ttrpg'), tag('fediverse')]))
      .mockResolvedValue(page([tag('fediverse')]));
    const { qc } = renderPage();
    qc.setQueryData(['followedTags'], [tag('ttrpg'), tag('fediverse')]);
    qc.setQueryData(['tagInfo', 'ttrpg'], { following: true });

    fireEvent.click(await screen.findByRole('button', { name: 'Unfollow #ttrpg' }));

    await waitFor(() => expect(api.unfollow).toHaveBeenCalledTimes(1));
    expect(api.tagSelect).toHaveBeenCalledWith('ttrpg');
    await waitFor(() => expect(screen.queryByRole('link', { name: '#ttrpg' })).toBeNull());
    expect(screen.getByRole('link', { name: '#fediverse' })).toBeInTheDocument();
    expect(qc.getQueryState(['followedTags'])?.isInvalidated).toBe(true);
    expect(qc.getQueryState(['tagInfo', 'ttrpg'])?.isInvalidated).toBe(true);
  });

  it('pins an unpinned tag to the profile by name', async () => {
    api.list.mockResolvedValue(page([tag('ttrpg')]));
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Pin #ttrpg to profile' }));

    await waitFor(() => expect(api.pin).toHaveBeenCalledWith({ name: 'ttrpg' }));
  });

  it('marks pinned tags case-insensitively and unpins them by featured-tag id', async () => {
    api.list.mockResolvedValue(page([tag('TTRPG'), tag('fediverse')]));
    api.featuredList
      .mockResolvedValueOnce([featured('f1', 'ttrpg')])
      .mockResolvedValue([]);
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Unpin #TTRPG from profile' }));

    await waitFor(() => expect(api.unpin).toHaveBeenCalledWith('f1'));
    expect(screen.getByRole('button', { name: 'Pin #fediverse to profile' })).toBeInTheDocument();
    await screen.findByRole('button', { name: 'Pin #TTRPG to profile' });
  });

  it('refreshes featured tags after pinning so Profile picks them up', async () => {
    api.list.mockResolvedValue(page([tag('ttrpg')]));
    const { qc } = renderPage();
    qc.setQueryData(['accountFeaturedTags', 'me'], []);

    fireEvent.click(await screen.findByRole('button', { name: 'Pin #ttrpg to profile' }));

    await waitFor(() =>
      expect(qc.getQueryState(['accountFeaturedTags', 'me'])?.isInvalidated).toBe(true),
    );
  });

  it('pages with the max_id from the Link header', async () => {
    api.list
      .mockResolvedValueOnce(
        page([tag('a')], '<https://home.example/api/v1/followed_tags?limit=40&max_id=88>; rel="next"'),
      )
      .mockResolvedValueOnce(page([tag('b')]));
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));

    expect(await screen.findByRole('link', { name: '#b' })).toBeInTheDocument();
    expect(api.list).toHaveBeenNthCalledWith(1, { limit: 40 });
    expect(api.list).toHaveBeenNthCalledWith(2, { limit: 40, maxId: '88' });
  });
});
