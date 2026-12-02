import type { InfiniteData, QueryClient, QueryKey } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import type { StreamEvent } from '../../utils/streamManager';
import type { FeedPage } from './useFeedTimeline';
import { mergeStreamedStatus, type ThreadData } from './useThread';
import { feedSourceOf, parseBoardKey, qk } from './queryKeys';

type Status = mastodon.v1.Status;

/**
 * Query prefixes to refetch after a reconnect, since events may have been
 * missed. Only mounted queries refetch at once; the rest are marked stale.
 */
const GAP_KEYS: QueryKey[] = [
  qk.notificationCount(),
  qk.notificationsAll(),
  qk.followRequestCount(),
  qk.conversationUnreadCount(),
  qk.feed('home'),
  qk.boardAll(),
  qk.threadAll(),
  qk.markerAll(),
];

function isStatus(value: unknown): value is Status {
  return (
    typeof value === 'object' && value !== null && typeof (value as { id?: unknown }).id === 'string'
  );
}

function isNotification(value: unknown): value is mastodon.v1.Notification {
  return isStatus(value) && typeof (value as { type?: unknown }).type === 'string';
}

const hasStatus = (list: Status[], id: string) =>
  list.some((s) => s.id === id || s.reblog?.id === id);

/** Swap an edited status in, including inside boosts of it; same array when nothing matches. */
function replaceStatus(list: Status[], status: Status): Status[] {
  if (!hasStatus(list, status.id)) return list;
  return list.map((item) => {
    if (item.id === status.id) return status;
    return item.reblog?.id === status.id ? { ...item, reblog: status } : item;
  });
}

function withoutStatus(list: Status[], id: string): Status[] {
  return hasStatus(list, id) ? list.filter((s) => s.id !== id && s.reblog?.id !== id) : list;
}

interface PageShape<P> {
  /** Key prefix shared by every cached query of this shape. */
  prefix: QueryKey;
  read: (page: P) => Status[];
  write: (page: P, list: Status[]) => P;
}

const BOARD_PAGES: PageShape<Status[]> = {
  prefix: qk.boardAll(),
  read: (page) => page,
  write: (_, list) => list,
};

const FEED_PAGES: PageShape<FeedPage> = {
  prefix: qk.feedAll(),
  read: (page) => page.topics,
  write: (page, topics) => ({ ...page, topics }),
};

type ListsFn = (lists: Status[][], key: QueryKey) => Status[][];

/** Apply `fn` to the page lists of every cached infinite query under `shape.prefix`. */
function remapLists<P>(queryClient: QueryClient, shape: PageShape<P>, fn: ListsFn): void {
  const { prefix, read, write } = shape;
  for (const [key, data] of queryClient.getQueriesData<InfiniteData<P>>({ queryKey: prefix })) {
    if (!data) continue;
    const before = data.pages.map(read);
    const after = fn(before, key);
    if (after.every((list, i) => list === before[i])) continue;
    queryClient.setQueryData<InfiniteData<P>>(key, {
      ...data,
      pages: data.pages.map((page, i) => (after[i] === before[i] ? page : write(page, after[i]))),
    });
  }
}

/** Whether a streamed status belongs on a board query, given its `all`/`any`/`none` filters. */
function boardAccepts(key: QueryKey, tag: string, status: Status): boolean {
  const { tag: boardTag, all, any, none } = parseBoardKey(key);
  if (boardTag?.toLowerCase() !== tag.toLowerCase()) return false;
  const names = new Set((status.tags ?? []).map((t) => t.name.toLowerCase()));
  const split = (joined?: string) => (joined ? joined.toLowerCase().split(',') : []);
  const anyOf = split(any);
  return (
    split(all).every((t) => names.has(t)) &&
    (anyOf.length === 0 || anyOf.some((t) => names.has(t))) &&
    !split(none).some((t) => names.has(t))
  );
}

/** Put a new topic at the top of the first page unless it is already listed. */
function prependTopic(lists: Status[][], status: Status): Status[][] {
  if (lists.length === 0 || lists.some((list) => hasStatus(list, status.id))) return lists;
  return [[status, ...lists[0]], ...lists.slice(1)];
}

function mergeIntoThreads(queryClient: QueryClient, status: Status): void {
  for (const [key, data] of queryClient.getQueriesData<ThreadData>({ queryKey: qk.threadAll() })) {
    const next = data ? mergeStreamedStatus(data, status) : data;
    if (next && next !== data) queryClient.setQueryData(key, next);
  }
}

/**
 * Route a streamed status into the caches. Replies and edits merge into every
 * cached thread that contains them. A new top-level status joins the home feed
 * (user stream) or the matching boards (`boardTag`, hashtag stream); an edit
 * only replaces the copies already listed.
 */
function applyStatus(
  queryClient: QueryClient,
  status: Status,
  { edit, boardTag }: { edit: boolean; boardTag?: string },
): void {
  mergeIntoThreads(queryClient, status);
  if (edit) {
    const replace = (lists: Status[][]) => lists.map((list) => replaceStatus(list, status));
    remapLists(queryClient, BOARD_PAGES, replace);
    remapLists(queryClient, FEED_PAGES, replace);
    return;
  }
  if (status.inReplyToId !== null) return;
  if (boardTag) {
    remapLists(queryClient, BOARD_PAGES, (lists, key) =>
      boardAccepts(key, boardTag, status) ? prependTopic(lists, status) : lists,
    );
  } else {
    remapLists(queryClient, FEED_PAGES, (lists, key) => (feedSourceOf(key) === 'home' ? prependTopic(lists, status) : lists));
  }
}

function applyDelete(queryClient: QueryClient, id: string): void {
  for (const [key, data] of queryClient.getQueriesData<ThreadData>({ queryKey: qk.threadAll() })) {
    if (!data?.descendants.some((p) => p.id === id)) continue;
    queryClient.setQueryData<ThreadData>(key, {
      ...data,
      descendants: data.descendants.filter((p) => p.id !== id),
    });
  }
  const remove = (lists: Status[][]) => lists.map((list) => withoutStatus(list, id));
  remapLists(queryClient, BOARD_PAGES, remove);
  remapLists(queryClient, FEED_PAGES, remove);
}

/** Bump the header badge and refresh lists a new notification touches. */
function applyNotification(queryClient: QueryClient, notification: mastodon.v1.Notification): void {
  queryClient.setQueryData<number>(qk.notificationCount(), (n) => (n === undefined ? n : n + 1));
  // Refetch rather than patch: grouped rows carry server-built group keys, counts and sample accounts.
  void queryClient.invalidateQueries({ queryKey: qk.notificationsAll() });
  if (notification.type === 'follow_request') {
    void queryClient.invalidateQueries({ queryKey: qk.followRequestCount() });
    void queryClient.invalidateQueries({ queryKey: qk.followRequests() });
  }
  // Direct messages arrive as mentions; Mastodon sends `conversation` events only on the `direct` stream.
  if (notification.type === 'mention' && notification.status?.visibility === 'direct') {
    void queryClient.invalidateQueries({ queryKey: qk.conversationUnreadCount() });
    void queryClient.invalidateQueries({ queryKey: qk.conversations() });
  }
}

function applyStatusEvent(queryClient: QueryClient, event: StreamEvent, boardTag?: string): void {
  if ((event.event === 'update' || event.event === 'status.update') && isStatus(event.payload)) {
    applyStatus(queryClient, event.payload, { edit: event.event === 'status.update', boardTag });
  } else if (event.event === 'delete' && typeof event.payload === 'string') {
    applyDelete(queryClient, event.payload);
  }
}

/** Handle one event from the `user` stream. */
export function applyUserEvent(queryClient: QueryClient, event: StreamEvent): void {
  if (event.event === 'notification' && isNotification(event.payload)) {
    applyNotification(queryClient, event.payload);
    return;
  }
  applyStatusEvent(queryClient, event);
}

/** Handle one event from a board's `hashtag` stream. */
export function applyHashtagEvent(queryClient: QueryClient, tag: string, event: StreamEvent): void {
  applyStatusEvent(queryClient, event, tag);
}

/** Refetch what the stream feeds, after a reconnect that may have dropped events. */
export function refreshAfterGap(queryClient: QueryClient): void {
  for (const queryKey of GAP_KEYS) void queryClient.invalidateQueries({ queryKey });
}
