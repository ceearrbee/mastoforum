import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { mastodon } from 'masto';
import Feed from './Feed';
import { SettingsProvider } from '../context/SettingsContext';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    client: undefined,
    credentials: { url: 'https://home.example', token: 't' },
  }),
}));

const samplePosts: mastodon.v1.Status[] = [
  {
    id: 'p1',
    content: '<p>First feed post body.</p>',
    spoilerText: '',
    createdAt: '2026-05-01T00:00:00Z',
    repliesCount: 2,
    reblogsCount: 0,
    favouritesCount: 0,
    tags: [],
    mediaAttachments: [
      {
        id: 'm1',
        type: 'image',
        previewUrl: 'https://img.example/preview.jpg',
        url: 'https://img.example/full.jpg',
        description: 'Sample photo',
      },
    ],
    emojis: [],
    account: {
      id: 'a1',
      acct: 'ada@social',
      displayName: 'Ada Lovelace',
      username: 'ada',
      avatar: '',
      emojis: [],
    },
  } as unknown as mastodon.v1.Status,
];

const marker = vi.hoisted(() => ({
  lastReadId: undefined as string | undefined,
  ready: true,
  advance: vi.fn(),
}));
vi.mock('../hooks/api/useMarker', () => ({ useMarker: () => marker }));

vi.mock('../hooks/api', () => ({
  useFeedTimeline: () => ({
    items: samplePosts,
    isLoading: false,
    error: null,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
  }),
  useThreadActivity: () => () => undefined,
  useLastReply: () => () => undefined,
}));

function renderFeed() {
  return render(
    <MemoryRouter>
      <SettingsProvider>
        <Feed />
      </SettingsProvider>
    </MemoryRouter>,
  );
}

describe('Feed post detail modes', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(cleanup);

  it('renders Titles, Expanded, and Full posts pills and switches between them', () => {
    const { container } = renderFeed();

    const titlesBtn = screen.getByRole('button', { name: 'Titles' });
    const expandedBtn = screen.getByRole('button', { name: 'Expanded' });
    const fullBtn = screen.getByRole('button', { name: 'Full posts' });

    expect(titlesBtn).toHaveAttribute('aria-pressed', 'true');
    expect(expandedBtn).toHaveAttribute('aria-pressed', 'false');
    expect(fullBtn).toHaveAttribute('aria-pressed', 'false');
    expect(container.querySelector('.post-content')).toBeNull();

    fireEvent.click(expandedBtn);
    expect(expandedBtn).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('.post-content')).toHaveTextContent('First feed post body.');
    expect(container.querySelector('[class*="bodyClamped"]')).not.toBeNull();
    expect(JSON.parse(localStorage.getItem('masto_settings') ?? '{}').feedDetail).toBe('expanded');

    fireEvent.click(fullBtn);
    expect(fullBtn).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('.post-content')).toHaveTextContent('First feed post body.');
    expect(container.querySelector('[class*="bodyClamped"]')).toBeNull();
    expect(JSON.parse(localStorage.getItem('masto_settings') ?? '{}').feedDetail).toBe('full');

    fireEvent.click(titlesBtn);
    expect(titlesBtn).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('.post-content')).toBeNull();
    expect(JSON.parse(localStorage.getItem('masto_settings') ?? '{}').feedDetail).toBe('titles');
  });

  it('migrates legacy feedExpanded: true to Full posts', () => {
    localStorage.setItem('masto_settings', JSON.stringify({ feedExpanded: true }));
    renderFeed();
    expect(screen.getByRole('button', { name: 'Full posts' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('migrates legacy feedExpanded: false to Titles', () => {
    localStorage.setItem('masto_settings', JSON.stringify({ feedExpanded: false }));
    renderFeed();
    expect(screen.getByRole('button', { name: 'Titles' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('toggles Show media / Hide media and persists feedShowMedia', () => {
    renderFeed();

    const showMediaBtn = screen.getByRole('button', { name: 'Show media' });
    const hideMediaBtn = screen.getByRole('button', { name: 'Hide media' });
    expect(showMediaBtn).toHaveAttribute('aria-pressed', 'true');
    expect(hideMediaBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('button', { name: 'Expanded' }));
    expect(screen.getByRole('img', { name: 'Sample photo' })).toBeInTheDocument();

    fireEvent.click(hideMediaBtn);
    expect(hideMediaBtn).toHaveAttribute('aria-pressed', 'true');
    expect(JSON.parse(localStorage.getItem('masto_settings') ?? '{}').feedShowMedia).toBe(false);
    expect(screen.queryByRole('img', { name: 'Sample photo' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Show image' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Full posts' }));
    expect(screen.queryByRole('img', { name: 'Sample photo' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Show image' })).toBeInTheDocument();

    fireEvent.click(showMediaBtn);
    expect(showMediaBtn).toHaveAttribute('aria-pressed', 'true');
    expect(JSON.parse(localStorage.getItem('masto_settings') ?? '{}').feedShowMedia).toBe(true);
    expect(screen.getByRole('img', { name: 'Sample photo' })).toBeInTheDocument();
  });
});

describe('Feed read marker', () => {
  beforeEach(() => {
    localStorage.clear();
    marker.lastReadId = 'p0';
    marker.ready = true;
    marker.advance.mockClear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('tags topics newer than the marker as New', () => {
    renderFeed();
    expect(screen.getByText('New')).toBeInTheDocument();
  });

  it('tags nothing when the marker already covers the topic or no marker exists yet', () => {
    marker.lastReadId = 'p1';
    renderFeed();
    expect(screen.queryByText('New')).toBeNull();
    cleanup();
    marker.lastReadId = undefined;
    renderFeed();
    expect(screen.queryByText('New')).toBeNull();
  });

  it('moves the marker to the newest topic after 3 seconds in view', () => {
    renderFeed();
    vi.advanceTimersByTime(2999);
    expect(marker.advance).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(marker.advance).toHaveBeenCalledWith('p1');
  });

  it('keeps the New tag in place after the marker moves', () => {
    const { rerender } = renderFeed();
    vi.advanceTimersByTime(3000);
    marker.lastReadId = 'p1';
    rerender(
      <MemoryRouter>
        <SettingsProvider>
          <Feed />
        </SettingsProvider>
      </MemoryRouter>,
    );
    expect(screen.getByText('New')).toBeInTheDocument();
  });

  it('waits for the server marker before tagging or advancing', () => {
    marker.ready = false;
    renderFeed();
    vi.advanceTimersByTime(10_000);
    expect(screen.queryByText('New')).toBeNull();
    expect(marker.advance).not.toHaveBeenCalled();
  });

  it('leaves the marker alone on the local and federated feeds', () => {
    localStorage.setItem('masto_settings', JSON.stringify({ feedSource: 'local' }));
    renderFeed();
    vi.advanceTimersByTime(10_000);
    expect(screen.queryByText('New')).toBeNull();
    expect(marker.advance).not.toHaveBeenCalled();
  });
});
