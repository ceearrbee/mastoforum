import { describe, expect, it } from 'vitest';
import type { mastodon } from 'masto';
import { threadFacts } from './threadFacts';
import type { ThreadData } from '../hooks/api/useThread';

const post = (id: string, accountId: string, createdAt: string) =>
  ({ id, createdAt, account: { id: accountId, acct: accountId } }) as unknown as mastodon.v1.Status;

describe('threadFacts', () => {
  const data: ThreadData = {
    ancestors: [],
    mainPost: post('root', 'ada', '2026-01-01T00:00:00Z'),
    descendants: [
      post('r1', 'bob', '2026-01-02T00:00:00Z'),
      post('r2', 'ada', '2026-01-04T00:00:00Z'),
      post('r3', 'bob', '2026-01-03T00:00:00Z'),
      post('r4', 'cy', '2026-01-02T12:00:00Z'),
    ],
  };

  it('counts replies below the root and everyone who posted', () => {
    const facts = threadFacts(data);
    expect(facts.replies).toBe(4);
    expect(facts.participants.map((p) => [p.account.id, p.posts])).toEqual([
      ['ada', 2],
      ['bob', 2],
      ['cy', 1],
    ]);
  });

  it('reports the newest reply by time, not by list order', () => {
    expect(threadFacts(data).lastReplyAt).toBe('2026-01-04T00:00:00Z');
  });

  it('uses the first ancestor as the root when opened on a reply', () => {
    const onReply: ThreadData = {
      ancestors: [post('root', 'ada', '2026-01-01T00:00:00Z')],
      mainPost: post('r1', 'bob', '2026-01-02T00:00:00Z'),
      descendants: [],
    };
    const facts = threadFacts(onReply);
    expect(facts.root.id).toBe('root');
    expect(facts.replies).toBe(1);
  });

  it('has no last reply for a thread nobody answered', () => {
    const lone: ThreadData = { ancestors: [], mainPost: post('root', 'ada', '2026-01-01T00:00:00Z'), descendants: [] };
    expect(threadFacts(lone)).toMatchObject({ replies: 0, lastReplyAt: null });
  });
});
