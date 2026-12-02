import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Home from './Home';
import { ASIDE_BREAKPOINT } from '../config';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ client: undefined, credentials: { url: 'https://home.example', token: 't' } }),
}));

const emptyList = {
  items: [],
  isLoading: false,
  error: null,
  hasNextPage: false,
  isFetchingNextPage: false,
  fetchNextPage: vi.fn(),
};
vi.mock('../hooks/api', () => ({
  useFollowedTags: () => ({ data: [] }),
  useBookmarks: () => emptyList,
  useFavourites: () => emptyList,
}));
vi.mock('../components/TrendingPanel', () => ({
  default: ({ parts }: { parts?: string[] }) => <p>trending: {parts?.join('+') ?? 'everything'}</p>,
}));
vi.mock('../components/WhoToFollow', () => ({ default: () => <p>who to follow</p> }));
vi.mock('../components/AnnouncementsBanner', () => ({ default: () => null }));

function viewport(widthPx: number) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query);
    return {
      matches: min ? widthPx >= Number(min[1]) : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
  }) as unknown as typeof window.matchMedia;
}

afterEach(cleanup);

describe('Home right column', () => {
  it('shows trending tags and suggestions in the aside, and the rest of trending in the page', () => {
    viewport(ASIDE_BREAKPOINT);
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    const aside = screen.getByRole('complementary', { name: 'Discover' });
    expect(within(aside).getByText('trending: tags')).toBeInTheDocument();
    expect(within(aside).getByText('who to follow')).toBeInTheDocument();
    expect(screen.getByText('trending: posts+links')).toBeInTheDocument();
    expect(screen.getAllByText('who to follow')).toHaveLength(1);
  });

  it('keeps one full trending panel in the page below the breakpoint', () => {
    viewport(ASIDE_BREAKPOINT - 1);
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('complementary', { name: 'Discover' })).toBeNull();
    expect(screen.getByText('trending: everything')).toBeInTheDocument();
    expect(screen.getAllByText('who to follow')).toHaveLength(1);
  });
});
