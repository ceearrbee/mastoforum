import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { mastodon } from 'masto';
import type { ThreadData } from './api';
import { recordRecentThread } from '../utils/recentThreads';
import {
  countUnread,
  firstUnseenId,
  getThreadSeen,
  nextUnreadId,
  markSeenAfter,
  markThreadSeen,
  useThreadReadMap,
} from '../utils/readState';
import { hashPostId } from '../utils/thread';

interface Options {
  threadData: ThreadData | undefined;
  /** Guests keep no history or read state: ids are only meaningful per account. */
  signedIn: boolean;
  /** `location.hash` on arrival; a `#post-<id>` permalink wins over the first unseen reply. */
  hash: string;
  byId: ReadonlyMap<string, mastodon.v1.Status>;
  /** Expands a post's collapsed ancestors, scrolls to it and highlights it. */
  revealPost: (postId: string, focus: boolean) => void;
}

/**
 * Read position of one thread: records it as recently viewed, jumps to the
 * permalinked or first unseen reply on arrival, marks replies seen after a
 * dwell, and exposes the unread count and ids for "Next unread" and "Mark read".
 */
export function useThreadReadState({ threadData, signedIn, hash, byId, revealPost }: Options) {
  const seenHandledRef = useRef<string | null>(null);
  const dwellCancelRef = useRef<(() => void) | null>(null);
  // Replies unseen when the thread opened. The dwell write marks them seen after
  // 3 s, so "Next unread" walks this snapshot plus replies streamed in later.
  const [openUnseen, setOpenUnseen] = useState<ReadonlySet<string>>(() => new Set());
  const lastJumpRef = useRef<string | null>(null);

  useEffect(() => {
    // Wait for the redirect to the root before recording or marking anything.
    if (!threadData || threadData.ancestors.length > 0) return;
    const tid = threadData.mainPost.id;
    if (signedIn) recordRecentThread(threadData.mainPost);

    // Run the read-position logic once per thread, not on every optimistic
    // cache update (which produces a fresh threadData reference).
    if (seenHandledRef.current === tid) return;
    seenHandledRef.current = tid;

    // Scroll to and briefly highlight the permalinked post, else the first
    // unseen reply (in time order). Collapsed parents are expanded first.
    const descendantIds = threadData.descendants.map((d) => d.id);
    const chronological = [...threadData.descendants]
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
      .map((d) => d.id);
    const linked = hashPostId(hash);
    const seen = signedIn ? getThreadSeen(tid) : undefined;
    const targetId = linked && byId.has(linked) ? linked : firstUnseenId(seen, chronological);
    const prior = seen?.seenIds;
    setOpenUnseen(new Set(prior ? chronological.filter((d) => !prior.includes(d)) : []));
    lastJumpRef.current = targetId ?? null;
    if (targetId) revealPost(targetId, false);

    // Only advance the read marker once the user has dwelled on the thread.
    if (signedIn) {
      dwellCancelRef.current?.();
      dwellCancelRef.current = markSeenAfter(
        tid,
        threadData.mainPost.repliesCount,
        3000,
        descendantIds,
      );
    }
    // hash, byId, signedIn and revealPost are read once per thread, guarded by seenHandledRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadData]);

  useEffect(() => () => dwellCancelRef.current?.(), []);

  // Count unseen descendants when ids were stored: repliesCount covers direct
  // replies only, so nested replies would never count as unread.
  const readMap = useThreadReadMap();
  const readState = threadData ? readMap[threadData.mainPost.id] : undefined;
  const unreadCount = threadData
    ? countUnread(readState, threadData.descendants, threadData.mainPost.repliesCount)
    : 0;

  const unreadIds = useMemo(() => {
    if (!threadData) return [];
    const seen = readState?.seenIds ? new Set(readState.seenIds) : null;
    return [...threadData.descendants]
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
      .map((d) => d.id)
      .filter((d) => openUnseen.has(d) || (seen !== null && !seen.has(d)));
  }, [threadData, readState, openUnseen]);

  const jumpToNextUnread = useCallback(() => {
    const target = nextUnreadId(unreadIds, lastJumpRef.current);
    if (!target) return;
    lastJumpRef.current = target;
    revealPost(target, true);
  }, [unreadIds, revealPost]);

  const markAllRead = useCallback(() => {
    if (!threadData) return;
    setOpenUnseen(new Set());
    // The pending dwell write would record the same snapshot; cancel it so the
    // explicit action is the only writer.
    dwellCancelRef.current?.();
    dwellCancelRef.current = null;
    markThreadSeen(
      threadData.mainPost.id,
      threadData.mainPost.repliesCount,
      threadData.descendants.map((d) => d.id),
    );
  }, [threadData]);

  return { unreadCount, unreadIds, jumpToNextUnread, markAllRead };
}
