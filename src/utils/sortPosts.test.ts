import { describe, expect, it } from 'vitest';
import type { mastodon } from 'masto';
import { newestReply, sortPosts } from './sortPosts';

const post = (id: string, createdAt: string, repliesCount: number) =>
  ({ id, createdAt, repliesCount }) as unknown as mastodon.v1.Status;

const posts = [
  post('a', '2024-01-02T00:00:00Z', 1),
  post('b', '2024-01-03T00:00:00Z', 5),
  post('c', '2024-01-01T00:00:00Z', 3),
];

describe('sortPosts', () => {
  it('orders newest by createdAt descending', () => {
    expect(sortPosts(posts, 'newest').map((p) => p.id)).toEqual(['b', 'a', 'c']);
  });

  it('orders replies by repliesCount descending', () => {
    expect(sortPosts(posts, 'replies').map((p) => p.id)).toEqual(['b', 'c', 'a']);
  });

  it('orders activity by createdAt when no replies are known', () => {
    expect(sortPosts(posts, 'activity').map((p) => p.id)).toEqual(['b', 'a', 'c']);
  });

  it('orders activity by the newest known reply', () => {
    const lookup = (id: string) =>
      id === 'c' ? new Date('2024-01-05T00:00:00Z').getTime() : undefined;
    expect(sortPosts(posts, 'activity', lookup).map((p) => p.id)).toEqual(['c', 'b', 'a']);
  });

  it('counts an edit as activity', () => {
    const edited = { ...posts[2], editedAt: '2024-01-04T00:00:00Z' } as mastodon.v1.Status;
    expect(sortPosts([posts[0], posts[1], edited], 'activity').map((p) => p.id)).toEqual([
      'c',
      'b',
      'a',
    ]);
  });

  it('does not mutate the input array', () => {
    sortPosts(posts, 'newest');
    expect(posts.map((p) => p.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('newestReply', () => {
  it('picks the reply with the latest createdAt regardless of order', () => {
    const replies = [
      post('r1', '2024-01-02T00:00:00Z', 0),
      post('r2', '2024-01-04T00:00:00Z', 0),
      post('r3', '2024-01-03T00:00:00Z', 0),
    ];
    expect(newestReply(replies)?.id).toBe('r2');
  });

  it('is undefined for no replies', () => {
    expect(newestReply([])).toBeUndefined();
  });
});
