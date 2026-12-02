import type { mastodon } from 'masto';
import type { ThreadData } from '../hooks/api/useThread';

export interface ThreadParticipant {
  account: mastodon.v1.Account;
  posts: number;
}

export interface ThreadFactsData {
  /** Posts below the root. */
  replies: number;
  /** Everyone who posted in the thread, most posts first; ties keep thread order. */
  participants: ThreadParticipant[];
  root: mastodon.v1.Status;
  /** Time of the newest reply, or null when nobody has replied. */
  lastReplyAt: string | null;
}

/** Summary figures for the thread page's side column. */
export function threadFacts({ ancestors, mainPost, descendants }: ThreadData): ThreadFactsData {
  const root = ancestors[0] ?? mainPost;
  const posts = [...ancestors, mainPost, ...descendants];
  const byAccount = new Map<string, ThreadParticipant>();
  for (const post of posts) {
    const known = byAccount.get(post.account.id);
    if (known) known.posts += 1;
    else byAccount.set(post.account.id, { account: post.account, posts: 1 });
  }
  const participants = [...byAccount.values()].sort((a, b) => b.posts - a.posts);
  const replies = posts.filter((p) => p.id !== root.id);
  const newest = replies.reduce<mastodon.v1.Status | null>(
    (best, p) => (!best || new Date(p.createdAt) > new Date(best.createdAt) ? p : best),
    null,
  );
  return {
    replies: replies.length,
    participants,
    root,
    lastReplyAt: newest?.createdAt ?? null,
  };
}
