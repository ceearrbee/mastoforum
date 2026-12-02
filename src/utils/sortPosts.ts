import type { mastodon } from 'masto';

export type SortKey = 'activity' | 'newest' | 'replies';

export const SORTS: { key: SortKey; label: string }[] = [
  { key: 'activity', label: 'Latest activity' },
  { key: 'newest', label: 'Newest' },
  { key: 'replies', label: 'Most replies' },
];

/** Epoch ms of the newest known reply in a thread, or undefined when unknown. */
export type ActivityLookup = (statusId: string) => number | undefined;

const time = (iso: string | null | undefined): number => (iso ? new Date(iso).getTime() : 0);

/** The newest of a thread's cached replies, or undefined when none are cached. */
export function newestReply(
  descendants: readonly mastodon.v1.Status[],
): mastodon.v1.Status | undefined {
  let newest: mastodon.v1.Status | undefined;
  for (const reply of descendants) {
    if (!newest || time(reply.createdAt) > time(newest.createdAt)) newest = reply;
  }
  return newest;
}

/**
 * Last known activity: creation, edit, or the newest reply the caller has seen.
 * Mastodon has no last-reply field, so replies count only once a thread is loaded.
 */
export function lastActivity(post: mastodon.v1.Status, lookup?: ActivityLookup): number {
  const threadId = (post.reblog ?? post).id;
  return Math.max(time(post.createdAt), time(post.editedAt), lookup?.(threadId) ?? 0);
}

export function sortPosts(
  posts: mastodon.v1.Status[],
  key: SortKey,
  lookup?: ActivityLookup,
): mastodon.v1.Status[] {
  const copy = posts.slice();
  switch (key) {
    case 'newest':
      return copy.sort((a, b) => time(b.createdAt) - time(a.createdAt));
    case 'replies':
      return copy.sort((a, b) => b.repliesCount - a.repliesCount);
    case 'activity':
      return copy.sort(
        (a, b) =>
          lastActivity(b, lookup) - lastActivity(a, lookup) || b.repliesCount - a.repliesCount,
      );
  }
}
