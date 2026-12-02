import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { feedSourceOf, isBoardKeyFor, isStatusKey, parseBoardKey, qk } from './queryKeys';

// Literal arrays the hooks cached under before the factory existed. A changed value
// would split one cache entry in two, or stop a prefix invalidation from matching.
describe('qk key shapes', () => {
  it.each([
    [qk.verifyCredentials('https://a.example'), ['verifyCredentials', 'https://a.example']],
    [qk.preferences('https://a.example'), ['preferences', 'https://a.example']],
    [qk.filters(), ['filters']],
    [qk.announcements(), ['announcements']],
    [qk.suggestions(), ['suggestions']],
    [qk.customEmojis(), ['customEmojis']],
    [qk.followedTags(), ['followedTags']],
    [qk.followedTagsList(), ['followedTagsList']],
    [qk.featuredTags(), ['featuredTags']],
    [qk.tagInfo('rpg'), ['tagInfo', 'rpg']],
    [qk.tagSearch('ttr'), ['tagSearch', 'ttr']],
    [qk.boardAll(), ['board']],
    [qk.board('RPG', 'a,b', '', 'c'), ['board', 'RPG', 'a,b', '', 'c']],
    [qk.feedAll(), ['feed']],
    [qk.feed('home'), ['feed', 'home']],
    [qk.bookmarks(), ['bookmarks']],
    [qk.favourites(), ['favourites']],
    [qk.marker('home'), ['marker', 'home']],
    [qk.markerAll(), ['marker']],
    [qk.threadAll(), ['thread']],
    [qk.thread('42'), ['thread', '42']],
    [qk.statusSource('42', 'v1'), ['statusSource', '42', 'v1']],
    [qk.statusHistory('42'), ['statusHistory', '42']],
    [qk.account('a@b.example'), ['account', 'a@b.example']],
    [qk.accountAll(), ['account']],
    [qk.accountStatuses('7'), ['accountStatuses', '7']],
    [qk.accountPinned('7'), ['accountPinned', '7']],
    [qk.accountFeaturedTags('7'), ['accountFeaturedTags', '7']],
    [qk.accountFeaturedTagsAll(), ['accountFeaturedTags']],
    [qk.accountEndorsements('7'), ['accountEndorsements', '7']],
    [qk.relationship('7'), ['relationship', '7']],
    [qk.relationshipAll(), ['relationship']],
    [qk.mutes(), ['mutes']],
    [qk.blocks(), ['blocks']],
    [qk.domainBlocks(), ['domainBlocks']],
    [qk.followRequests(), ['followRequests']],
    [qk.followRequestCount(), ['followRequestCount']],
    [qk.lists(), ['lists']],
    [qk.list('3'), ['list', '3']],
    [qk.listMembers('3'), ['listMembers', '3']],
    [qk.listTimeline('3'), ['listTimeline', '3']],
    [qk.notificationsAll(), ['notifications']],
    [qk.notificationCount(), ['notificationCount']],
    [qk.conversations(), ['conversations']],
    [qk.conversationUnreadCount(), ['conversationUnreadCount']],
    [qk.scheduledStatuses(), ['scheduledStatuses']],
    [qk.search('q', 'accounts'), ['search', 'q', 'accounts']],
    [qk.searchAll(), ['search']],
    [qk.trendingTagsAll(), ['trends', 'tags']],
    [qk.trendingTags(8), ['trends', 'tags', 8]],
    [qk.trendingStatuses(), ['trends', 'statuses']],
    [qk.trendingLinks(), ['trends', 'links']],
    [qk.instanceRules(), ['instanceRules']],
    [qk.reportRecentPosts('7'), ['reportRecentPosts', '7']],
  ])('%j', (actual, expected) => {
    expect(actual).toEqual(expected);
  });

  it('lower-cases the tag in boardIndex keys', () => {
    expect(qk.boardIndex('RpG')).toEqual(['boardIndex', 'rpg']);
  });

  it('names the notification view in the key', () => {
    expect(qk.notifications(true, 'all')).toEqual(['notifications', 'grouped', 'all']);
    expect(qk.notifications(false, 'mentions')).toEqual(['notifications', 'flat', 'mentions']);
  });

  it('keeps undefined ids in the key instead of dropping them', () => {
    expect(qk.accountPinned(undefined)).toEqual(['accountPinned', undefined]);
    expect(qk.thread(undefined)).toEqual(['thread', undefined]);
  });
});

describe('prefix keys', () => {
  it('threadAll invalidates every cached thread but nothing else', () => {
    const client = new QueryClient();
    client.setQueryData(qk.thread('1'), 'one');
    client.setQueryData(qk.thread('2'), 'two');
    client.setQueryData(qk.account('a'), 'acct');
    void client.invalidateQueries({ queryKey: qk.threadAll() });
    expect(client.getQueryState(qk.thread('1'))?.isInvalidated).toBe(true);
    expect(client.getQueryState(qk.thread('2'))?.isInvalidated).toBe(true);
    expect(client.getQueryState(qk.account('a'))?.isInvalidated).toBe(false);
  });

  it('trendingTagsAll matches every tag limit but not trending posts', () => {
    const client = new QueryClient();
    client.setQueryData(qk.trendingTags(8), []);
    client.setQueryData(qk.trendingTags(20), []);
    client.setQueryData(qk.trendingStatuses(), []);
    void client.invalidateQueries({ queryKey: qk.trendingTagsAll() });
    expect(client.getQueryState(qk.trendingTags(8))?.isInvalidated).toBe(true);
    expect(client.getQueryState(qk.trendingTags(20))?.isInvalidated).toBe(true);
    expect(client.getQueryState(qk.trendingStatuses())?.isInvalidated).toBe(false);
  });

  it('notificationsAll matches both grouped and flat views', () => {
    const client = new QueryClient();
    client.setQueryData(qk.notifications(true, 'all'), []);
    client.setQueryData(qk.notifications(false, 'all'), []);
    void client.invalidateQueries({ queryKey: qk.notificationsAll() });
    expect(client.getQueryState(qk.notifications(true, 'all'))?.isInvalidated).toBe(true);
    expect(client.getQueryState(qk.notifications(false, 'all'))?.isInvalidated).toBe(true);
  });

  it('accountFeaturedTagsAll matches every profile', () => {
    const client = new QueryClient();
    client.setQueryData(qk.accountFeaturedTags('1'), []);
    client.setQueryData(qk.accountFeaturedTags('2'), []);
    void client.invalidateQueries({ queryKey: qk.accountFeaturedTagsAll() });
    expect(client.getQueryState(qk.accountFeaturedTags('1'))?.isInvalidated).toBe(true);
    expect(client.getQueryState(qk.accountFeaturedTags('2'))?.isInvalidated).toBe(true);
  });
});

describe('parseBoardKey', () => {
  it('round-trips the parts given to qk.board', () => {
    expect(parseBoardKey(qk.board('RPG', 'a,b', 'c', 'd'))).toEqual({
      tag: 'RPG',
      all: 'a,b',
      any: 'c',
      none: 'd',
    });
  });
});

describe('isBoardKeyFor', () => {
  it('matches board and boardIndex keys of the tag in any case', () => {
    expect(isBoardKeyFor(qk.board('RPG', '', '', ''), 'rpg')).toBe(true);
    expect(isBoardKeyFor(qk.board('rpg', '', '', ''), 'RPG')).toBe(true);
    expect(isBoardKeyFor(qk.boardIndex('RPG'), 'rpg')).toBe(true);
  });

  it('rejects other tags and other roots', () => {
    expect(isBoardKeyFor(qk.board('dnd', '', '', ''), 'rpg')).toBe(false);
    expect(isBoardKeyFor(qk.tagInfo('rpg'), 'rpg')).toBe(false);
    expect(isBoardKeyFor(qk.thread('rpg'), 'rpg')).toBe(false);
  });
});

describe('feedSourceOf', () => {
  it('reads the source of a feed key', () => {
    expect(feedSourceOf(qk.feed('local'))).toBe('local');
  });
});

describe('isStatusKey', () => {
  it('is true for timelines, boards, lists, threads and trending posts', () => {
    for (const key of [
      qk.feed('home'),
      qk.board('rpg', '', '', ''),
      qk.listTimeline('3'),
      qk.thread('1'),
      qk.trendingStatuses(),
    ]) {
      expect(isStatusKey(key)).toBe(true);
    }
  });

  it('is false for search, bookmarks, profiles and trending tags', () => {
    for (const key of [
      qk.search('q', 'statuses'),
      qk.bookmarks(),
      qk.favourites(),
      qk.accountStatuses('7'),
      qk.trendingTags(8),
      qk.mutes(),
    ]) {
      expect(isStatusKey(key)).toBe(false);
    }
  });
});
