import type { QueryKey } from '@tanstack/react-query';

/**
 * Every query key. `xAll()` is the shared prefix for prefix invalidation; undefined ids stay in
 * the key (`['accountPinned', undefined]`), matching what the hooks cached before.
 */
export const qk = {
  // Signed-in user
  verifyCredentials: (instanceUrl: string | undefined) => ['verifyCredentials', instanceUrl] as const,
  preferences: (instanceUrl: string | undefined) => ['preferences', instanceUrl] as const,
  filters: () => ['filters'] as const,
  announcements: () => ['announcements'] as const,
  suggestions: () => ['suggestions'] as const,
  customEmojis: () => ['customEmojis'] as const,

  // Tags and boards
  followedTags: () => ['followedTags'] as const,
  followedTagsList: () => ['followedTagsList'] as const,
  featuredTags: () => ['featuredTags'] as const,
  tagInfo: (tag: string) => ['tagInfo', tag] as const,
  tagSearch: (query: string) => ['tagSearch', query] as const,
  boardAll: () => ['board'] as const,
  board: (tag: string, all: string, any: string, none: string) =>
    ['board', tag, all, any, none] as const,
  boardIndex: (tag: string) => ['boardIndex', tag.toLowerCase()] as const,

  // Timelines
  feedAll: () => ['feed'] as const,
  feed: (source: string) => ['feed', source] as const,
  bookmarks: () => ['bookmarks'] as const,
  favourites: () => ['favourites'] as const,
  marker: (timeline: string) => ['marker', timeline] as const,
  markerAll: () => ['marker'] as const,

  // Threads
  threadAll: () => ['thread'] as const,
  thread: (id: string | undefined) => ['thread', id] as const,
  statusSource: (id: string | null, version: string) => ['statusSource', id, version] as const,
  statusHistory: (id: string | null) => ['statusHistory', id] as const,

  // Accounts
  account: (acct: string) => ['account', acct] as const,
  accountAll: () => ['account'] as const,
  accountStatuses: (accountId: string | undefined) => ['accountStatuses', accountId] as const,
  accountPinned: (accountId: string | undefined) => ['accountPinned', accountId] as const,
  accountFeaturedTags: (accountId: string | undefined) =>
    ['accountFeaturedTags', accountId] as const,
  accountFeaturedTagsAll: () => ['accountFeaturedTags'] as const,
  accountEndorsements: (accountId: string | undefined) =>
    ['accountEndorsements', accountId] as const,
  relationship: (accountId: string) => ['relationship', accountId] as const,
  relationshipAll: () => ['relationship'] as const,
  mutes: () => ['mutes'] as const,
  blocks: () => ['blocks'] as const,
  domainBlocks: () => ['domainBlocks'] as const,
  followRequests: () => ['followRequests'] as const,
  followRequestCount: () => ['followRequestCount'] as const,

  // Lists
  lists: () => ['lists'] as const,
  list: (id: string | undefined) => ['list', id] as const,
  listMembers: (id: string) => ['listMembers', id] as const,
  listTimeline: (id: string | undefined) => ['listTimeline', id] as const,

  // Inbox
  notificationsAll: () => ['notifications'] as const,
  notifications: (grouped: boolean, filterKey: string) =>
    ['notifications', grouped ? 'grouped' : 'flat', filterKey] as const,
  notificationCount: () => ['notificationCount'] as const,
  conversations: () => ['conversations'] as const,
  conversationUnreadCount: () => ['conversationUnreadCount'] as const,
  scheduledStatuses: () => ['scheduledStatuses'] as const,

  // Discovery and reporting
  search: (q: string, type: string) => ['search', q, type] as const,
  searchAll: () => ['search'] as const,
  trendingTagsAll: () => ['trends', 'tags'] as const,
  trendingTags: (limit: number) => ['trends', 'tags', limit] as const,
  trendingStatuses: () => ['trends', 'statuses'] as const,
  trendingLinks: () => ['trends', 'links'] as const,
  instanceRules: () => ['instanceRules'] as const,
  reportRecentPosts: (accountId: string) => ['reportRecentPosts', accountId] as const,
};

/** Board query shape: tag as written in the URL, then the sorted `all`/`any`/`none` filters. */
export interface BoardKeyParts {
  tag: string;
  all: string;
  any: string;
  none: string;
}

/** Split a key built by `qk.board` back into its parts. */
export function parseBoardKey(key: QueryKey): BoardKeyParts {
  const [, tag, all, any, none] = key as string[];
  return { tag, all, any, none };
}

/** True for `board` and `boardIndex` queries of one tag, whatever case the key holds. */
export function isBoardKeyFor(key: QueryKey, tag: string): boolean {
  return (
    (key[0] === qk.boardAll()[0] || key[0] === qk.boardIndex('')[0]) &&
    String(key[1]).toLowerCase() === tag.toLowerCase()
  );
}

/** The feed source (`home`, `local`, `federated`) of a `qk.feed` key. */
export function feedSourceOf(key: QueryKey): unknown {
  return key[1];
}

// Roots that hold other people's timelines. Bookmarks, favourites and profiles are left out
// (muting does not remove those server-side), and so is `search`: it pages by offset.
const STATUS_ROOTS: ReadonlySet<string> = new Set<string>([
  qk.feedAll()[0],
  qk.boardAll()[0],
  qk.listTimeline('')[0],
  qk.threadAll()[0],
]);

/** True for queries that cache statuses from timelines, boards, lists, threads and trending posts. */
export function isStatusKey(key: QueryKey): boolean {
  const trending = qk.trendingStatuses();
  return STATUS_ROOTS.has(String(key[0])) || (key[0] === trending[0] && key[1] === trending[1]);
}
