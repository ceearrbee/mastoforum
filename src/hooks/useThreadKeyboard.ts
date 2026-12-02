import { useCallback, useMemo, type RefObject } from 'react';
import type { mastodon } from 'masto';
import { displayStatus } from '../utils/status';
import { togglePostCollapse } from '../utils/collapsedPosts';
import { scrollIntoViewMotionSafe } from '../utils/motion';
import { useKeyboardShortcuts } from '../utils/useKeyboardShortcuts';

interface Options {
  /** Rendered post <article> elements by displayed id. */
  postEls: RefObject<Map<string, HTMLElement>>;
  visiblePosts: mastodon.v1.Status[];
  visiblePostIds: string[];
  isGuest: boolean;
  jumpToNextUnread: () => void;
  toggleCollapseAll: () => void;
  /** Mounts a post a windowed list has not rendered; false when there is nothing to scroll to. */
  scrollToPost: (postId: string, align: 'start' | 'center') => boolean;
  focusWhenMounted: (postId: string) => void;
  startReply: (post: mastodon.v1.Status | null) => void;
  scrollToComposer: () => void;
  openShortcutsHelp: () => void;
}

/** Thread page shortcuts: n next unread, j/k move between posts, c/C collapse, r reply, / search, ? help. */
export function useThreadKeyboard({
  postEls,
  visiblePosts,
  visiblePostIds,
  isGuest,
  jumpToNextUnread,
  toggleCollapseAll,
  scrollToPost,
  focusWhenMounted,
  startReply,
  scrollToComposer,
  openShortcutsHelp,
}: Options): void {
  // Collapse state is keyed by the wrapper status id (what PostCard toggles),
  // while the element registry is keyed by the displayed id; keep both.
  const collapseIdByDisplayId = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of visiblePosts) map.set(displayStatus(p).id, p.id);
    return map;
  }, [visiblePosts]);

  /** The post whose card currently holds focus, for the collapse shortcut. */
  const focusedPostId = useCallback((): string | undefined => {
    const active = document.activeElement;
    for (const displayId of visiblePostIds) {
      const el = postEls.current.get(displayId);
      if (el && (el === active || el.contains(active))) return collapseIdByDisplayId.get(displayId);
    }
    return undefined;
  }, [postEls, visiblePostIds, collapseIdByDisplayId]);

  const focusPost = (delta: number) => {
    const ids = visiblePostIds;
    if (ids.length === 0) return;
    const active = document.activeElement;
    let currentIndex = ids.findIndex((pid) => {
      const el = postEls.current.get(pid);
      return !!el && (el === active || el.contains(active));
    });
    if (currentIndex === -1) {
      // Nothing in a post is focused yet: start from the first card below the
      // viewport top, preserving the prior behavior.
      currentIndex = ids.findIndex((pid) => {
        const el = postEls.current.get(pid);
        return !!el && el.getBoundingClientRect().top > 100;
      });
    }
    const next = Math.max(
      0,
      Math.min(ids.length - 1, (currentIndex === -1 ? 0 : currentIndex) + delta),
    );
    const target = postEls.current.get(ids[next]);
    if (!target) {
      // Windowed list: mount the post, then setPostEl focuses it as it attaches.
      if (scrollToPost(ids[next], 'center')) focusWhenMounted(ids[next]);
      return;
    }
    target.focus({ preventScroll: false });
    scrollIntoViewMotionSafe(target, { block: 'center' });
  };

  useKeyboardShortcuts({
    n: (e) => {
      e.preventDefault();
      jumpToNextUnread();
    },
    j: () => focusPost(1),
    k: () => focusPost(-1),
    c: (e) => {
      const postId = focusedPostId();
      if (!postId) return;
      e.preventDefault();
      togglePostCollapse(postId, false);
    },
    C: (e) => {
      e.preventDefault();
      toggleCollapseAll();
    },
    r: (e) => {
      e.preventDefault();
      const root = visiblePosts[0];
      if (isGuest) scrollToComposer();
      else if (root) startReply(root);
    },
    '/': (e) => {
      e.preventDefault();
      // Reaches into the Header search input, which lives in a sibling landmark;
      // a cross-AppShell ref registry would be overkill for this one target.
      document.getElementById('header-search')?.focus();
    },
    '?': (e) => {
      e.preventDefault();
      openShortcutsHelp();
    },
  });
}
