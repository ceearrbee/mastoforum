import { describe, expect, it } from 'vitest';
import type { mastodon } from 'masto';
import {
  describeRow,
  filterByKey,
  groupsCursor,
  mergePages,
  rowFromNotification,
  rowsFromGroups,
  type NotificationRow,
} from './notifications';

const account = (id: string, displayName = id) =>
  ({ id, acct: id, username: id, displayName }) as unknown as mastodon.v1.Account;

const row = (extra: Partial<NotificationRow> = {}): NotificationRow => ({
  key: 'g1',
  type: 'favourite',
  latestId: '10',
  count: 1,
  accounts: [account('ana', 'Ana')],
  ...extra,
});

const sentence = (r: NotificationRow) => {
  const { names, action } = describeRow(r);
  return [names, action].filter(Boolean).join(' ');
};

describe('describeRow', () => {
  it('names one actor', () => {
    expect(sentence(row())).toBe('Ana favourited your post');
  });

  it('counts the others in a group', () => {
    expect(sentence(row({ count: 5 }))).toBe('Ana and 4 others favourited your post');
    expect(sentence(row({ count: 2 }))).toBe('Ana and 1 other favourited your post');
  });

  it('words each grouped type', () => {
    expect(sentence(row({ type: 'reblog', count: 3 }))).toBe('Ana and 2 others boosted your post');
    expect(sentence(row({ type: 'follow', count: 3 }))).toBe('Ana and 2 others followed you');
  });

  it('falls back to the username when there is no display name', () => {
    expect(sentence(row({ accounts: [account('ana', '')] }))).toBe('ana favourited your post');
  });

  it('gives events with no actor a sentence of their own', () => {
    expect(sentence(row({ type: 'moderation_warning', accounts: [] }))).toBe(
      'A moderator sent you a warning',
    );
  });
});

describe('rowFromNotification', () => {
  it('turns a v1 notification into a single-notification row', () => {
    const n = {
      id: '7',
      type: 'mention',
      createdAt: '2026-01-01T00:00:00Z',
      account: account('ana'),
      status: { id: 's1' },
    } as unknown as mastodon.v1.Notification;
    expect(rowFromNotification(n)).toMatchObject({
      key: '7',
      latestId: '7',
      count: 1,
      type: 'mention',
      status: { id: 's1' },
    });
  });

  it('drops the account of an event that has no actor', () => {
    const n = { id: '8', type: 'severed_relationships', account: account('me') } as unknown as mastodon.v1.Notification;
    expect(rowFromNotification(n).accounts).toEqual([]);
  });
});

const group = (extra: Record<string, unknown>) => ({
  groupKey: 'favourite-s1-x',
  type: 'favourite',
  notificationsCount: 5,
  mostRecentNotificationId: '50',
  sampleAccountIds: ['b', 'a', 'gone'],
  statusId: 's1',
  latestPageNotificationAt: '2026-01-02T00:00:00Z',
  ...extra,
});

const results = (...groups: Record<string, unknown>[]) =>
  ({
    accounts: [account('a', 'Ana'), account('b', 'Ben')],
    statuses: [{ id: 's1' }],
    notificationGroups: groups,
  }) as unknown as mastodon.v1.GroupedNotificationsResults;

describe('rowsFromGroups', () => {
  it('resolves sample accounts most recent first and the status by id', () => {
    const [r] = rowsFromGroups(results(group({})));
    expect(r).toMatchObject({
      key: 'favourite-s1-x',
      latestId: '50',
      count: 5,
      status: { id: 's1' },
      createdAt: '2026-01-02T00:00:00Z',
    });
    expect(r.accounts.map((a) => a.id)).toEqual(['b', 'a']);
    expect(sentence(r)).toBe('Ben and 4 others favourited your post');
  });

  it('keeps a row whose sample accounts are missing or malformed', () => {
    const [r] = rowsFromGroups(results(group({ sampleAccountIds: 'oops', statusId: undefined })));
    expect(r.accounts).toEqual([]);
    expect(r.status).toBeUndefined();
  });
});

describe('groupsCursor', () => {
  it('is the oldest notification id the page covers, by numeric order', () => {
    const page = results(
      group({ groupKey: 'a', mostRecentNotificationId: '100', pageMinId: '40' }),
      group({ groupKey: 'b', mostRecentNotificationId: '90', pageMinId: '85' }),
      group({ groupKey: 'c', mostRecentNotificationId: '9', pageMinId: undefined }),
    );
    expect(groupsCursor(page)).toBe('9');
    expect(groupsCursor(results(group({ pageMinId: '100' }), group({ pageMinId: '99' })))).toBe('99');
  });

  it('is undefined for an empty page', () => {
    expect(groupsCursor(results())).toBeUndefined();
  });
});

describe('mergePages', () => {
  it('joins pages in order', () => {
    expect(mergePages([[row({ key: 'a' })], [row({ key: 'b' })]]).map((r) => r.key)).toEqual(['a', 'b']);
  });

  it('merges a group that continues on the next page into its first row', () => {
    const merged = mergePages([
      [row({ key: 'x', count: 3, accounts: [account('a'), account('b')] })],
      [row({ key: 'x', count: 4, accounts: [account('b'), account('c')] }), row({ key: 'y' })],
    ]);
    expect(merged.map((r) => r.key)).toEqual(['x', 'y']);
    expect(merged[0].count).toBe(4);
    expect(merged[0].accounts.map((a) => a.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('filterByKey', () => {
  it('maps a key to its type lists and unknown keys to All', () => {
    expect(filterByKey('mentions').types).toEqual(['mention']);
    expect(filterByKey('other').excludeTypes).toContain('favourite');
    expect(filterByKey('bogus').key).toBe('all');
    expect(filterByKey(null).key).toBe('all');
  });
});
