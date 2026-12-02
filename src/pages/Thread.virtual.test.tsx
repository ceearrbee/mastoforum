import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { mastodon } from 'masto';
import Thread from './Thread';
import { SettingsProvider } from '../context/SettingsContext';
import { THREAD_VIRTUALIZE_THRESHOLD } from '../config';
import { fakeVirtualizer } from '../test/fakeVirtualizer';

vi.mock('@tanstack/react-virtual', () => import('../test/fakeVirtualizer'));

const credentials = { url: 'https://home.example', token: 't' };

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ client: {} as mastodon.rest.Client, credentials }),
}));

function st(id: string, inReplyToId: string | null, minute: number): mastodon.v1.Status {
  return {
    id,
    inReplyToId,
    createdAt: new Date(Date.UTC(2025, 0, 1, 0, minute)).toISOString(),
    editedAt: null,
    content: `<p>Body of ${id}.</p>`,
    spoilerText: '',
    favouritesCount: 0,
    reblogsCount: 0,
    repliesCount: 0,
    mediaAttachments: [],
    emojis: [],
    tags: [],
    account: { id: 'a1', acct: 'ada@social', displayName: 'Ada', username: 'ada', avatar: '' },
  } as unknown as mastodon.v1.Status;
}

/**
 * M plus 70 direct replies R1..R70, created in order. R1 has a nested chain
 * (G1, then G2 under G1) and R40 has one child (C40); in tree view those share
 * their reply's branch. Flat positions: M=0, R1=1, G1=2, G2=3, R<k>=k+2 up to
 * R40=42, C40=43, then R<k>=k+3. Tree branches: M=0, R<k>=k.
 */
const REPLIES = 70;
function buildDescendants(): mastodon.v1.Status[] {
  const out: mastodon.v1.Status[] = [];
  let minute = 1;
  for (let i = 1; i <= REPLIES; i++) {
    out.push(st(`R${i}`, 'M', minute++));
    if (i === 1) {
      out.push(st('G1', 'R1', minute++));
      out.push(st('G2', 'G1', minute++));
    }
    if (i === 40) out.push(st('C40', 'R40', minute++));
  }
  return out;
}

const mainPost = st('M', null, 0);
const thread = vi.hoisted(() => ({
  data: null as null | {
    ancestors: mastodon.v1.Status[];
    mainPost: mastodon.v1.Status;
    descendants: mastodon.v1.Status[];
  },
}));

vi.mock('../hooks/api', () => ({
  useCurrentUser: () => ({ data: { id: 'me' } }),
  useThread: () => ({
    threadData: thread.data,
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

function renderThread(view: 'flat' | 'tree', entry = '/thread/M') {
  localStorage.setItem('masto_settings', JSON.stringify({ threadView: view }));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[entry]}>
        <SettingsProvider>
          <Routes>
            <Route path="/thread/:id" element={<Thread />} />
          </Routes>
        </SettingsProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function renderedPostIds(container: HTMLElement): string[] {
  return [...container.querySelectorAll('article[id^="post-"]')].map((el) =>
    el.id.replace('post-', ''),
  );
}

const post = (container: HTMLElement, id: string) =>
  container.querySelector(`#post-${id}`) as HTMLElement | null;

const CENTER = { align: 'center', behavior: 'auto' };

function seedSeenExcept(unseen: string[]) {
  const all = thread.data!.descendants.map((d) => d.id).filter((id) => !unseen.includes(id));
  localStorage.setItem(
    'mastoforum_thread_read',
    JSON.stringify({ M: { seenReplies: all.length, seenIds: all, updatedAt: 1 } }),
  );
}

function addAnchor(href: string): HTMLAnchorElement {
  const link = document.createElement('a');
  link.href = href;
  document.body.appendChild(link);
  return link;
}

describe('Thread with a windowed post list', () => {
  beforeEach(() => {
    localStorage.clear();
    window.location.hash = '';
    fakeVirtualizer.reset();
    Element.prototype.scrollIntoView = vi.fn();
    thread.data = { ancestors: [], mainPost, descendants: buildDescendants() };
  });

  afterEach(cleanup);

  it('uses a thread that is above the threshold', () => {
    expect(thread.data!.descendants.length + 1).toBeGreaterThan(THREAD_VIRTUALIZE_THRESHOLD);
  });

  it('mounts only the windowed posts in flat view', () => {
    const { container } = renderThread('flat');
    expect(renderedPostIds(container)).toEqual(['M', 'R1', 'G1', 'G2', 'R2']);
    expect(container.querySelectorAll('[data-virtual-item]')).toHaveLength(5);
  });

  it('mounts whole top-level branches in tree view', () => {
    const { container } = renderThread('tree');
    // Branches: M | R1 (with G1, G2) | R2 | R3 | R4
    expect(container.querySelectorAll('[data-virtual-item]')).toHaveLength(5);
    expect(renderedPostIds(container)).toEqual(['M', 'R1', 'G1', 'G2', 'R2', 'R3', 'R4']);
  });

  it('keeps post numbers and indentation inside a branch', () => {
    const { container } = renderThread('tree');
    const g2 = post(container, 'G2')!;
    expect(g2.textContent).toContain('#4');
    expect(g2.className).toMatch(/indent-3/);
  });

  it('renders short threads as plain DOM', () => {
    thread.data = { ancestors: [], mainPost, descendants: buildDescendants().slice(0, 5) };
    const { container } = renderThread('flat');
    expect(container.querySelector('[data-virtual-item]')).toBeNull();
    expect(renderedPostIds(container)).toHaveLength(6);
  });

  describe('j and k', () => {
    it('j mounts and focuses a post that is outside the window', async () => {
      const { container } = renderThread('flat');
      post(container, 'R2')!.focus();
      expect(post(container, 'R3')).toBeNull();

      fireEvent.keyDown(document, { key: 'j' });

      expect(fakeVirtualizer.scrollToIndex).toHaveBeenCalledWith(5, CENTER);
      await waitFor(() => expect(post(container, 'R3')).toHaveFocus());
    });

    it('k mounts and focuses a post before the window', async () => {
      const { container } = renderThread('flat');
      post(container, 'R2')!.focus();
      fireEvent.keyDown(document, { key: 'j' });
      await waitFor(() => expect(post(container, 'R3')).toHaveFocus());
      // The window now starts at item 3 (G2), so G1 at item 2 is unmounted.
      expect(post(container, 'G1')).toBeNull();

      fireEvent.keyDown(document, { key: 'k' });
      await waitFor(() => expect(post(container, 'R2')).toHaveFocus());
      fireEvent.keyDown(document, { key: 'k' });
      await waitFor(() => expect(post(container, 'G2')).toHaveFocus());
      fireEvent.keyDown(document, { key: 'k' });

      expect(fakeVirtualizer.scrollToIndex).toHaveBeenLastCalledWith(2, CENTER);
      await waitFor(() => expect(post(container, 'G1')).toHaveFocus());
    });

    it('j moves by post, not by branch, in tree view', async () => {
      const { container } = renderThread('tree');
      post(container, 'R4')!.focus();
      expect(post(container, 'R5')).toBeNull();

      fireEvent.keyDown(document, { key: 'j' });

      // Branches: M=0, R1+G1+G2=1, R2=2, R3=3, R4=4, so R5 is branch 5.
      expect(fakeVirtualizer.scrollToIndex).toHaveBeenCalledWith(5, CENTER);
      await waitFor(() => expect(post(container, 'R5')).toHaveFocus());
    });

    it('j stops at the last post without scrolling', () => {
      fakeVirtualizer.windowSize = 200;
      const { container } = renderThread('flat');
      const last = renderedPostIds(container).at(-1)!;
      post(container, last)!.focus();

      fireEvent.keyDown(document, { key: 'j' });

      expect(fakeVirtualizer.scrollToIndex).not.toHaveBeenCalled();
      expect(post(container, last)).toHaveFocus();
    });
  });

  describe('first unread reply', () => {
    it('scrolls to an unmounted unread post in flat view', async () => {
      seedSeenExcept(['R40']);
      const { container } = renderThread('flat');
      await waitFor(() => expect(fakeVirtualizer.scrollToIndex).toHaveBeenCalledWith(42, CENTER));
      await waitFor(() => expect(post(container, 'R40')).not.toBeNull());
    });

    it('scrolls to the branch that holds a nested unread post in tree view', async () => {
      seedSeenExcept(['C40']);
      const { container } = renderThread('tree');
      await waitFor(() => expect(fakeVirtualizer.scrollToIndex).toHaveBeenCalledWith(40, CENTER));
      await waitFor(() => expect(post(container, 'C40')).not.toBeNull());
    });

    it('does not scroll when everything was seen', async () => {
      seedSeenExcept([]);
      renderThread('flat');
      await new Promise((r) => setTimeout(r, 100));
      expect(fakeVirtualizer.scrollToIndex).not.toHaveBeenCalled();
    });

    it('"n" mounts and focuses the next unread post', async () => {
      seedSeenExcept(['R20', 'R60']);
      const { container } = renderThread('flat');
      // Opening jumps to the first unread, R20 (flat item 22).
      await waitFor(() => expect(fakeVirtualizer.scrollToIndex).toHaveBeenCalledWith(22, CENTER));

      fireEvent.keyDown(document, { key: 'n' });

      // R60 is flat item 63.
      await waitFor(() => expect(fakeVirtualizer.scrollToIndex).toHaveBeenCalledWith(63, CENTER));
      await waitFor(() => expect(post(container, 'R60')).toHaveFocus());
    });
  });

  describe('#post-<id> links', () => {
    it('jumps to the post named in the URL on arrival, ahead of the first unread', async () => {
      seedSeenExcept(['R20']);
      const { container } = renderThread('flat', '/thread/M#post-R50');
      // R50 is flat item 53; the unread R20 is not scrolled to.
      await waitFor(() => expect(fakeVirtualizer.scrollToIndex).toHaveBeenCalledWith(53, CENTER));
      await new Promise((r) => setTimeout(r, 100));
      expect(fakeVirtualizer.scrollToIndex.mock.calls.map((c) => c[0])).toEqual([53]);
      expect(post(container, 'R50')).not.toBeNull();
    });

    it('follows a click on an anchor to an unmounted post', async () => {
      const { container } = renderThread('flat');
      const link = addAnchor('#post-R30');
      fireEvent.click(link);
      // R30 is flat item 32.
      await waitFor(() => expect(fakeVirtualizer.scrollToIndex).toHaveBeenCalledWith(32, CENTER));
      await waitFor(() => expect(post(container, 'R30')).not.toBeNull());
      link.remove();
    });

    it('follows a hash change, such as the back button', async () => {
      const { container } = renderThread('flat');
      act(() => {
        window.location.hash = '#post-R30';
      });
      await waitFor(() => expect(fakeVirtualizer.scrollToIndex).toHaveBeenCalledWith(32, CENTER));
      await waitFor(() => expect(post(container, 'R30')).not.toBeNull());
    });

    it('leaves a mounted target to the browser', async () => {
      renderThread('flat');
      const link = addAnchor('#post-R2');
      fireEvent.click(link);
      await new Promise((r) => setTimeout(r, 100));
      expect(fakeVirtualizer.scrollToIndex).not.toHaveBeenCalled();
      link.remove();
    });

    it('ignores a link to a post that is not in the thread', async () => {
      renderThread('flat');
      const link = addAnchor('#post-nope');
      fireEvent.click(link);
      await new Promise((r) => setTimeout(r, 100));
      expect(fakeVirtualizer.scrollToIndex).not.toHaveBeenCalled();
      link.remove();
    });
  });

  describe('read marking', () => {
    it('marks every reply seen after the dwell, not just the mounted ones', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        renderThread('flat');
        act(() => {
          vi.advanceTimersByTime(3100);
        });
        const stored = JSON.parse(localStorage.getItem('mastoforum_thread_read') ?? '{}');
        expect(stored.M.seenIds).toHaveLength(thread.data!.descendants.length);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
