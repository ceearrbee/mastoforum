import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { mastodon } from 'masto';
import Thread from './Thread';
import { SettingsProvider } from '../context/SettingsContext';
import { ASIDE_BREAKPOINT } from '../config';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    client: {} as mastodon.rest.Client,
    credentials: { url: 'https://home.example', token: 't' },
  }),
}));

const status = (id: string, replyTo: string | null, createdAt: string) =>
  ({
    id,
    inReplyToId: replyTo,
    createdAt,
    editedAt: null,
    content: `<p>Body of ${id}.</p>`,
    spoilerText: '',
    visibility: 'public',
    favouritesCount: 0,
    reblogsCount: 0,
    repliesCount: 0,
    mediaAttachments: [],
    emojis: [],
    tags: [{ name: 'dnd' }],
    account: { id: 'a1', acct: 'ada', displayName: 'Ada', username: 'ada', avatar: '' },
  }) as unknown as mastodon.v1.Status;

vi.mock('../hooks/api', () => ({
  useCurrentUser: () => ({ data: { id: 'me' } }),
  useThread: () => ({
    threadData: {
      ancestors: [],
      mainPost: status('M', null, '2025-01-01T00:00:00Z'),
      descendants: [status('C1', 'M', '2025-01-02T00:00:00Z')],
    },
    isLoading: false,
    error: null,
    actionError: null,
    setActionError: vi.fn(),
    handleAction: vi.fn(),
    muteMutation: { mutate: vi.fn(), isPending: false },
    deleteMutation: { mutate: vi.fn() },
    syncRemoteMutation: { mutate: vi.fn(), isPending: false },
  }),
}));
vi.mock('../components/ComposerEditor', () => ({ default: () => null }));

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

function renderThread() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/thread/M']}>
        <SettingsProvider>
          <Routes>
            <Route path="/thread/:id" element={<Thread />} />
          </Routes>
        </SettingsProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  // @ts-expect-error restoring jsdom's lack of matchMedia
  delete window.matchMedia;
});

describe('Thread on a wide screen', () => {
  it('moves Watch from the toolbar to the thread facts column', () => {
    viewport(ASIDE_BREAKPOINT);
    renderThread();
    const facts = screen.getByRole('complementary', { name: 'Thread facts' });
    expect(within(facts).getByRole('link', { name: '#dnd' })).toBeInTheDocument();
    expect(within(facts).getByRole('button', { name: 'Watch thread' })).toBeInTheDocument();
    const toolbar = screen.getByRole('toolbar', { name: 'Thread view controls' });
    expect(within(toolbar).queryByRole('button', { name: 'Watch' })).toBeNull();
  });

  it('keeps the narrow layout unchanged: no facts column, Watch in the toolbar', () => {
    viewport(ASIDE_BREAKPOINT - 1);
    renderThread();
    expect(screen.queryByRole('complementary', { name: 'Thread facts' })).toBeNull();
    const toolbar = screen.getByRole('toolbar', { name: 'Thread view controls' });
    expect(within(toolbar).getByRole('button', { name: 'Watch' })).toBeInTheDocument();
  });
});
