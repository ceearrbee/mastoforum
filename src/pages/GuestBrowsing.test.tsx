import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Board from './Board';
import Feed from './Feed';
import Home from './Home';
import Thread from './Thread';
import GuestBanner from '../components/GuestBanner';
import { AuthProvider } from '../context/AuthContext';
import { SettingsProvider } from '../context/SettingsContext';
import { initiateMastodonLogin } from '../utils/auth';

vi.mock('../utils/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/auth')>()),
  initiateMastodonLogin: vi.fn(async () => {}),
}));

const GUEST = 'https://guest.example';

/** A status as the API sends it (snake_case); masto camel-cases it on the way in. */
function apiStatus(id: string, replyTo: string | null, createdAt: string, extra = {}) {
  return {
    id,
    in_reply_to_id: replyTo,
    created_at: createdAt,
    edited_at: null,
    content: `<p>Body of ${id}.</p>`,
    spoiler_text: '',
    visibility: 'public',
    favourites_count: 3,
    reblogs_count: 2,
    replies_count: 1,
    media_attachments: [],
    emojis: [],
    mentions: [],
    tags: [{ name: 'dnd', url: '' }],
    account: {
      id: 'a1',
      acct: 'ada',
      username: 'ada',
      display_name: 'Ada',
      avatar: '',
      emojis: [],
    },
    ...extra,
  };
}

interface Seen {
  path: string;
  auth: string | null;
}
const seen: Seen[] = [];
const refuse = vi.hoisted(() => ({ on: false }));

/** Endpoints that need an account; a guest must never reach them. */
const ACCOUNT_ONLY =
  /\/(notifications|markers|verify_credentials|preferences|followed_tags|featured_tags|conversations|follow_requests|filters|announcements|lists|suggestions|bookmarks|favourites|mutes|scheduled_statuses|streaming)/;

function route(url: URL): unknown {
  const p = url.pathname;
  if (p === '/api/v2/instance') return { version: '4.5.1', configuration: {} };
  if (p === '/api/v1/timelines/tag/dnd') return [apiStatus('T', null, '2026-01-01T00:00:00Z')];
  if (p === '/api/v1/timelines/public') {
    return [apiStatus('L1', null, '2026-01-01T00:00:00Z', { tags: [] })];
  }
  if (p === '/api/v1/tags/dnd') return { name: 'dnd', url: '', history: [], following: false };
  if (p === '/api/v1/statuses/T') return apiStatus('T', null, '2026-01-01T00:00:00Z');
  if (p === '/api/v1/statuses/T/context') {
    return { ancestors: [], descendants: [apiStatus('R1', 'T', '2026-01-02T00:00:00Z', { tags: [] })] };
  }
  if (p.startsWith('/api/v1/trends/')) return [];
  return null;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  seen.length = 0;
  refuse.on = false;
  vi.mocked(initiateMastodonLogin).mockClear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request | string) => {
      const req = typeof input === 'string' ? new Request(input) : input;
      const url = new URL(req.url);
      seen.push({ path: url.pathname + url.search, auth: req.headers.get('authorization') });
      if (refuse.on && url.pathname !== '/api/v2/instance') {
        return new Response(JSON.stringify({ error: 'This method requires an authenticated user' }), {
          status: 422,
          headers: { 'content-type': 'application/json' },
        });
      }
      const body = route(url);
      if (body === null) return new Response('{"error":"not found"}', { status: 404 });
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderAt(path: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <SettingsProvider>
          <MemoryRouter initialEntries={[path]}>
            <GuestBanner />
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/feed" element={<Feed />} />
              <Route path="/board/:tag" element={<Board />} />
              <Route path="/thread/:id" element={<Thread />} />
            </Routes>
          </MemoryRouter>
        </SettingsProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

const asGuest = () => localStorage.setItem('mastoforum_guest_instance', GUEST);

/** Waits for the reply to show; its text node is replaced once after the first paint. */
const threadLoaded = () =>
  waitFor(() => expect(screen.getByText(/Body of R1/)).toBeInTheDocument());

function expectNoAccountRequests() {
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.filter((s) => s.auth !== null)).toEqual([]);
  expect(seen.filter((s) => ACCOUNT_ONLY.test(s.path))).toEqual([]);
}

describe('guest Home', () => {
  it('offers to browse without signing in and then shows the guest home', async () => {
    renderAt('/');
    fireEvent.change(screen.getByLabelText('Mastodon instance'), { target: { value: 'guest.example' } });
    fireEvent.click(screen.getByRole('button', { name: 'Browse without signing in' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'guest.example' })).toBeInTheDocument();
    expect(localStorage.getItem('mastoforum_guest_instance')).toBe(GUEST);
    expect(initiateMastodonLogin).not.toHaveBeenCalled();
    expect(screen.getByRole('region', { name: 'Guest browsing' })).toHaveTextContent(/without signing in/i);
  });

  it('still signs in from the same form', async () => {
    renderAt('/');
    fireEvent.change(screen.getByLabelText('Mastodon instance'), { target: { value: 'guest.example' } });
    fireEvent.click(screen.getByRole('button', { name: /connect & sign in/i }));
    await waitFor(() => expect(initiateMastodonLogin).toHaveBeenCalledWith('guest.example'));
    expect(localStorage.getItem('mastoforum_guest_instance')).toBeNull();
  });

  it('reports an unreachable instance and stays on the form', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 502 })));
    renderAt('/');
    fireEvent.change(screen.getByLabelText('Mastodon instance'), { target: { value: 'down.example' } });
    fireEvent.click(screen.getByRole('button', { name: 'Browse without signing in' }));
    expect(await screen.findByText(/could not reach/i)).toBeInTheDocument();
    expect(localStorage.getItem('mastoforum_guest_instance')).toBeNull();
  });

  it('lets the visitor sign in at the instance they were reading', async () => {
    asGuest();
    renderAt('/');
    fireEvent.click(screen.getAllByRole('button', { name: 'Sign in' })[0]);
    await waitFor(() => expect(initiateMastodonLogin).toHaveBeenCalledWith(GUEST));
  });
});

describe('guest Board', () => {
  it('lists topics from the public tag timeline without a token', async () => {
    asGuest();
    renderAt('/board/dnd');
    expect(await screen.findByText(/Body of T/)).toBeInTheDocument();
    expect(seen.some((s) => s.path.startsWith('/api/v1/timelines/tag/dnd'))).toBe(true);
    expectNoAccountRequests();
  });

  it('replaces follow, pin and new-topic with one sign-in prompt', async () => {
    asGuest();
    renderAt('/board/dnd');
    await screen.findByText(/Body of T/);
    expect(screen.getByRole('button', { name: 'Sign in to follow or post' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /follow tag/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /new topic/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /pin/i })).toBeNull();
  });

  it('explains a refused read and offers sign-in', async () => {
    asGuest();
    refuse.on = true;
    renderAt('/board/dnd');
    expect(await screen.findByText('Sign-in required')).toBeInTheDocument();
    expect(screen.getByText(/guest\.example only shows this to signed-in users/)).toBeInTheDocument();
    // The page's own button follows the banner's.
    fireEvent.click(screen.getAllByRole('button', { name: 'Sign in' }).at(-1)!);
    await waitFor(() => expect(initiateMastodonLogin).toHaveBeenCalledWith(GUEST));
    expect(screen.queryByText('Failed to load board')).toBeNull();
  });
});

describe('guest Feed', () => {
  it('reads the local timeline and offers no home timeline', async () => {
    asGuest();
    localStorage.setItem('masto_settings', JSON.stringify({ feedSource: 'home' }));
    renderAt('/feed');
    expect(await screen.findByText(/Body of L1/)).toBeInTheDocument();
    expect(seen.some((s) => s.path.startsWith('/api/v1/timelines/public?') && s.path.includes('local=true'))).toBe(true);
    expect(seen.some((s) => s.path.startsWith('/api/v1/timelines/home'))).toBe(false);
    expect(screen.queryByRole('button', { name: 'Home' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Local' })).toBeInTheDocument();
    expectNoAccountRequests();
  });

  it('explains a refused federated timeline', async () => {
    asGuest();
    localStorage.setItem('masto_settings', JSON.stringify({ feedSource: 'federated' }));
    refuse.on = true;
    renderAt('/feed');
    expect(await screen.findByText('Sign-in required')).toBeInTheDocument();
  });
});

describe('guest Thread', () => {
  it('reads the status and its context without a token', async () => {
    asGuest();
    renderAt('/thread/T');
    await threadLoaded();
    expect(seen.map((s) => s.path)).toEqual(
      expect.arrayContaining(['/api/v1/statuses/T', '/api/v1/statuses/T/context']),
    );
    expectNoAccountRequests();
  });

  it('hides every write action and offers sign-in to reply', async () => {
    asGuest();
    renderAt('/thread/T');
    await threadLoaded();
    for (const name of [/^like/i, /^boost/i, /^save/i, /^reply$/i, /^quote/i, /^watch/i, /mute thread/i, /mark read/i]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    // One prompt on each of the two posts, one where the reply form would be.
    expect(screen.getAllByRole('button', { name: 'Sign in to reply' })).toHaveLength(3);
    expect(screen.queryByLabelText(/reply body/i)).toBeNull();
    expect(screen.getAllByText('3 likes · 2 boosts')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /sync/i })).toBeNull();
  });

  it('records no recent thread and no read state for a guest', async () => {
    asGuest();
    renderAt('/thread/T');
    await threadLoaded();
    expect(localStorage.getItem('recent_threads')).toBeNull();
    expect(localStorage.getItem('mastoforum_thread_read')).toBeNull();
  });

  it('shows the sign-in notice when the server refuses the thread', async () => {
    asGuest();
    refuse.on = true;
    renderAt('/thread/T');
    expect(await screen.findByText('Sign-in required')).toBeInTheDocument();
    expect(screen.queryByText('Failed to load thread')).toBeNull();
  });
});
