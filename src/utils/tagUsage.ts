import type { mastodon } from 'masto';

/** Tag history reports uses and accounts as strings; junk counts as 0. */
function count(value: string | undefined): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** Today's use count from a tag's history (newest day first), 0 when absent. */
export function usesToday(tag: Pick<mastodon.v1.Tag, 'history'>): number {
  return count(tag.history?.[0]?.uses);
}

const WEEK_DAYS = 7;

/**
 * Posts over the newest 7 days of a tag's history, and the most accounts posting
 * on any one of those days. Null when the server reports no history. Daily
 * account counts overlap between days, so they are not summed.
 */
export function weeklyUsage(
  tag: Pick<mastodon.v1.Tag, 'history'>,
): { posts: number; peakPeople: number } | null {
  if (!tag.history?.length) return null;
  // `day` is a UNIX timestamp; sorting makes the window independent of array order.
  const week = [...tag.history].sort((a, b) => count(b.day) - count(a.day)).slice(0, WEEK_DAYS);
  return {
    posts: week.reduce((sum, d) => sum + count(d.uses), 0),
    peakPeople: Math.max(...week.map((d) => count(d.accounts))),
  };
}

export function weeklyUsageLabel({
  posts,
  peakPeople,
}: {
  posts: number;
  peakPeople: number;
}): string {
  const postsPart = `${posts} ${posts === 1 ? 'post' : 'posts'} this week`;
  if (peakPeople <= 0) return postsPart;
  return `${postsPart}, ${peakPeople} ${peakPeople === 1 ? 'person' : 'people'} on the busiest day`;
}
