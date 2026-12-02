import type { mastodon } from 'masto';
import { compareIds } from './ids';
import { displayNameOf } from './status';

type NotificationType = mastodon.v1.NotificationType;

/** Types the server may merge into one group; Mastodon 4.3 groups exactly these. */
export const GROUPED_TYPES: readonly NotificationType[] = ['favourite', 'reblog', 'follow'];

/** One line on the Notifications page: a single notification, or a group of them. */
export interface NotificationRow {
  /** Group key (v2) or notification id (v1); unique within the list. */
  key: string;
  type: NotificationType;
  /** Newest notification id in the row, which is what the read marker compares against. */
  latestId: string;
  /** Notifications the row stands for; above 1 only for a group. */
  count: number;
  /** Most recent actor first. May hold fewer accounts than `count`. */
  accounts: mastodon.v1.Account[];
  status?: mastodon.v1.Status;
  createdAt?: string;
}

export interface NotificationFilter {
  key: string;
  label: string;
  types?: readonly NotificationType[];
  excludeTypes?: readonly NotificationType[];
}

export const NOTIFICATION_FILTERS: readonly NotificationFilter[] = [
  { key: 'all', label: 'All' },
  { key: 'mentions', label: 'Mentions', types: ['mention'] },
  { key: 'favourites', label: 'Favourites', types: ['favourite'] },
  { key: 'boosts', label: 'Boosts', types: ['reblog'] },
  { key: 'follows', label: 'Follows', types: ['follow'] },
  { key: 'other', label: 'Other', excludeTypes: ['mention', 'favourite', 'reblog', 'follow'] },
];

/** The filter for a `?type=` value; anything unknown means All. */
export function filterByKey(key: string | null | undefined): NotificationFilter {
  return NOTIFICATION_FILTERS.find((f) => f.key === key) ?? NOTIFICATION_FILTERS[0];
}

/** Types that report an event on the user's account, with no other account acting. */
const ACTORLESS = new Set<NotificationType>(['severed_relationships', 'moderation_warning']);

export function rowFromNotification(n: mastodon.v1.Notification): NotificationRow {
  return {
    key: n.id,
    type: n.type,
    latestId: n.id,
    count: 1,
    accounts: ACTORLESS.has(n.type) ? [] : [n.account],
    status: 'status' in n ? (n.status ?? undefined) : undefined,
    createdAt: n.createdAt,
  };
}

/** Rows for a `GET /api/v2/notifications` page; accounts and statuses are looked up by id. */
export function rowsFromGroups(results: mastodon.v1.GroupedNotificationsResults): NotificationRow[] {
  const accountById = new Map(results.accounts.map((a) => [a.id, a]));
  const statusById = new Map(results.statuses.map((s) => [s.id, s]));
  return results.notificationGroups.map((group) => {
    // masto types the sample ids as a string, but the server sends a list.
    const sampleIds: unknown = group.sampleAccountIds;
    const ids = Array.isArray(sampleIds) ? (sampleIds as string[]) : [];
    return {
      key: group.groupKey,
      type: group.type,
      latestId: group.mostRecentNotificationId,
      count: group.notificationsCount,
      accounts: ids.flatMap((id) => accountById.get(id) ?? []),
      status: group.statusId ? statusById.get(group.statusId) : undefined,
      createdAt: group.latestPageNotificationAt,
    };
  });
}

/** The `max_id` that continues after a v2 page: the oldest notification it covers. */
export function groupsCursor(results: mastodon.v1.GroupedNotificationsResults): string | undefined {
  return results.notificationGroups
    .map((g) => g.pageMinId ?? g.mostRecentNotificationId)
    .reduce<string | undefined>(
      (min, id) => (min === undefined || compareIds(id, min) < 0 ? id : min),
      undefined,
    );
}

/**
 * Concatenate pages. The server can return one group at the end of a page and
 * again at the start of the next, so rows with the same key are merged into the
 * first, keeping its position and adding accounts it has not listed.
 */
export function mergePages(pages: readonly (readonly NotificationRow[])[]): NotificationRow[] {
  const byKey = new Map<string, NotificationRow>();
  for (const row of pages.flat()) {
    const first = byKey.get(row.key);
    if (!first) {
      byKey.set(row.key, row);
      continue;
    }
    const known = new Set(first.accounts.map((a) => a.id));
    byKey.set(row.key, {
      ...first,
      count: Math.max(first.count, row.count),
      accounts: [...first.accounts, ...row.accounts.filter((a) => !known.has(a.id))],
    });
  }
  return [...byKey.values()];
}

function verbFor(type: NotificationType): string {
  switch (type) {
    case 'mention':
      return 'mentioned you';
    case 'reblog':
      return 'boosted your post';
    case 'favourite':
      return 'favourited your post';
    case 'follow':
      return 'followed you';
    case 'follow_request':
      return 'requested to follow you';
    case 'poll':
      return 'poll you voted in ended';
    case 'status':
      return 'posted';
    case 'update':
      return 'edited their post';
    case 'quote':
      return 'quoted your post';
    case 'quoted_update':
      return 'edited a post you quoted';
    case 'admin.sign_up':
      return 'signed up';
    case 'admin.report':
      return 'reported a user';
    case 'severed_relationships':
      return 'Some of your follow relationships were severed';
    case 'moderation_warning':
      return 'A moderator sent you a warning';
    default:
      return type;
  }
}

/** The bold part ("Ana and 4 others") and the rest ("favourited your post") of a row's sentence. */
export function describeRow(row: NotificationRow): { names: string; action: string } {
  const action = verbFor(row.type);
  const [first] = row.accounts;
  if (!first) return { names: '', action };
  const others = row.count - 1;
  const name = displayNameOf(first);
  return {
    names: others > 0 ? `${name} and ${others} ${others === 1 ? 'other' : 'others'}` : name,
    action,
  };
}
