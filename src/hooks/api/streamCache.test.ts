import { describe, expect, it } from 'vitest';
import { QueryClient, type InfiniteData } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import type { StreamEvent } from '../../utils/streamManager';
import { applyHashtagEvent, applyUserEvent, refreshAfterGap } from './streamCache';
import type { FeedPage } from './useFeedTimeline';
import type { ThreadData } from './useThread';

type Status = mastodon.v1.Status;

const status = (id: string, extra: Record<string, unknown> = {}) =>
  ({ id, content: id, inReplyToId: null, tags: [], reblog: null, ...extra }) as unknown as Status;

const event = (name: string, payload: unknown, stream = ['user']): StreamEvent => ({
  stream,
  event: name,
  payload,
});

const tagged = (id: string, ...names: string[]) => status(id, { tags: names.map((name) => ({ name })) });

function client() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
}

const feedData = (...ids: string[]): InfiniteData<FeedPage> => ({
  pages: [{ topics: ids.map((id) => status(id)), lastId: ids.at(-1) }],
  pageParams: [undefined],
});
const boardData = (...ids: string[]): InfiniteData<Status[]> => ({
  pages: [ids.map((id) => status(id))],
  pageParams: [undefined],
});
const feedIds = (qc: QueryClient, source = 'home') =>
  qc.getQueryData<InfiniteData<FeedPage>>(['feed', source])?.pages[0].topics.map((s) => s.id);
const boardIds = (qc: QueryClient, key: string[]) =>
  qc.getQueryData<InfiniteData<Status[]>>(key)?.pages[0].map((s) => s.id);

describe('user stream: threads', () => {
  const thread = (): ThreadData => ({
    mainPost: status('root'),
    ancestors: [],
    descendants: [status('r1', { inReplyToId: 'root' })],
  });

  it('appends a reply to every cached thread that contains its parent', () => {
    const qc = client();
    qc.setQueryData(['thread', 'root'], thread());
    qc.setQueryData(['thread', 'other'], { ...thread(), mainPost: status('other'), descendants: [] });

    applyUserEvent(qc, event('update', status('r2', { inReplyToId: 'r1' })));

    expect(qc.getQueryData<ThreadData>(['thread', 'root'])?.descendants.map((s) => s.id)).toEqual(['r1', 'r2']);
    expect(qc.getQueryData<ThreadData>(['thread', 'other'])?.descendants).toEqual([]);
  });

  it('replaces an edited reply in place', () => {
    const qc = client();
    qc.setQueryData(['thread', 'root'], thread());
    applyUserEvent(qc, event('status.update', status('r1', { inReplyToId: 'root', content: 'edited' })));
    expect(qc.getQueryData<ThreadData>(['thread', 'root'])?.descendants[0].content).toBe('edited');
  });

  it('removes a deleted reply', () => {
    const qc = client();
    qc.setQueryData(['thread', 'root'], thread());
    applyUserEvent(qc, event('delete', 'r1'));
    expect(qc.getQueryData<ThreadData>(['thread', 'root'])?.descendants).toEqual([]);
  });

  it('keeps the same data object when nothing in the thread changes', () => {
    const qc = client();
    const before = thread();
    qc.setQueryData(['thread', 'root'], before);
    applyUserEvent(qc, event('update', status('x', { inReplyToId: 'elsewhere' })));
    applyUserEvent(qc, event('delete', 'unknown'));
    expect(qc.getQueryData(['thread', 'root'])).toBe(before);
  });
});

describe('user stream: home feed', () => {
  it('puts a new top-level status at the top of the home feed only', () => {
    const qc = client();
    qc.setQueryData(['feed', 'home'], feedData('a', 'b'));
    qc.setQueryData(['feed', 'local'], feedData('a'));
    applyUserEvent(qc, event('update', status('c')));
    expect(feedIds(qc)).toEqual(['c', 'a', 'b']);
    expect(feedIds(qc, 'local')).toEqual(['a']);
  });

  it('does not list a reply, or a status that is already listed', () => {
    const qc = client();
    qc.setQueryData(['feed', 'home'], feedData('a'));
    applyUserEvent(qc, event('update', status('r', { inReplyToId: 'a' })));
    applyUserEvent(qc, event('update', status('a')));
    expect(feedIds(qc)).toEqual(['a']);
  });

  it('keeps the raw paging cursor when it inserts a topic', () => {
    const qc = client();
    qc.setQueryData(['feed', 'home'], feedData('a', 'b'));
    applyUserEvent(qc, event('update', status('c')));
    expect(qc.getQueryData<InfiniteData<FeedPage>>(['feed', 'home'])?.pages[0].lastId).toBe('b');
  });

  it('replaces an edit, including inside a boost of it, and never inserts one', () => {
    const qc = client();
    const boost = status('boost', { reblog: status('orig') });
    qc.setQueryData(['feed', 'home'], { ...feedData('a'), pages: [{ topics: [boost, status('a')], lastId: 'a' }] });
    const edited = status('orig', { content: 'edited' });
    applyUserEvent(qc, event('status.update', edited));
    applyUserEvent(qc, event('status.update', status('new')));
    const topics = qc.getQueryData<InfiniteData<FeedPage>>(['feed', 'home'])?.pages[0].topics;
    expect(topics?.map((s) => s.id)).toEqual(['boost', 'a']);
    expect(topics?.[0].reblog?.content).toBe('edited');
  });

  it('drops a deleted status and boosts of it from feeds and boards', () => {
    const qc = client();
    qc.setQueryData(['feed', 'home'], {
      pages: [{ topics: [status('boost', { reblog: status('orig') }), status('a')], lastId: 'a' }],
      pageParams: [undefined],
    });
    qc.setQueryData(['board', 'dnd', '', '', ''], boardData('orig', 'z'));
    applyUserEvent(qc, event('delete', 'orig'));
    expect(feedIds(qc)).toEqual(['a']);
    expect(boardIds(qc, ['board', 'dnd', '', '', ''])).toEqual(['z']);
  });
});

describe('hashtag stream: boards', () => {
  it('adds a new topic to the board for that tag, case-insensitively, once', () => {
    const qc = client();
    const key = ['board', 'DnD', '', '', ''];
    qc.setQueryData(key, boardData('a'));
    qc.setQueryData(['board', 'art', '', '', ''], boardData('a'));
    const topic = tagged('n', 'dnd');
    applyHashtagEvent(qc, 'dnd', event('update', topic, ['hashtag', 'dnd']));
    applyHashtagEvent(qc, 'dnd', event('update', topic, ['hashtag', 'dnd']));
    expect(boardIds(qc, key)).toEqual(['n', 'a']);
    expect(boardIds(qc, ['board', 'art', '', '', ''])).toEqual(['a']);
  });

  it('skips boards whose all, any or none filters reject the status', () => {
    const qc = client();
    const needsAll = ['board', 'dnd', 'rpg', '', ''];
    const needsAny = ['board', 'dnd', '', 'osr,5e', ''];
    const forbids = ['board', 'dnd', '', '', 'nsfw'];
    for (const key of [needsAll, needsAny, forbids]) qc.setQueryData(key, boardData('a'));

    applyHashtagEvent(qc, 'dnd', event('update', tagged('n', 'dnd', 'nsfw')));
    expect(boardIds(qc, needsAll)).toEqual(['a']);
    expect(boardIds(qc, needsAny)).toEqual(['a']);
    expect(boardIds(qc, forbids)).toEqual(['a']);

    applyHashtagEvent(qc, 'dnd', event('update', tagged('m', 'dnd', 'rpg', '5E')));
    expect(boardIds(qc, needsAll)).toEqual(['m', 'a']);
    expect(boardIds(qc, needsAny)).toEqual(['m', 'a']);
    expect(boardIds(qc, forbids)).toEqual(['m', 'a']);
  });

  it('merges a tagged reply into its cached thread without adding it as a topic', () => {
    const qc = client();
    const key = ['board', 'dnd', '', '', ''];
    qc.setQueryData(key, boardData('root'));
    qc.setQueryData(['thread', 'root'], { mainPost: status('root'), ancestors: [], descendants: [] });
    applyHashtagEvent(qc, 'dnd', event('update', tagged('r', 'dnd')));
    const reply = { ...tagged('r2', 'dnd'), inReplyToId: 'root' } as Status;
    applyHashtagEvent(qc, 'dnd', event('update', reply));
    expect(boardIds(qc, key)).toEqual(['r', 'root']);
    expect(qc.getQueryData<ThreadData>(['thread', 'root'])?.descendants.map((s) => s.id)).toEqual(['r2']);
  });
});

describe('user stream: notifications', () => {
  const notification = (type: string, extra: Record<string, unknown> = {}) =>
    event('notification', { id: 'n1', type, ...extra });

  it('bumps the badge count and leaves it alone when it has not loaded', () => {
    const qc = client();
    applyUserEvent(qc, notification('favourite'));
    expect(qc.getQueryData(['notificationCount'])).toBeUndefined();

    qc.setQueryData(['notificationCount'], 2);
    applyUserEvent(qc, notification('favourite'));
    expect(qc.getQueryData(['notificationCount'])).toBe(3);
  });

  it('refetches every cached notification list, grouped or flat, rather than patching groups', () => {
    const qc = client();
    const keys = [
      ['notifications', 'grouped', 'all'],
      ['notifications', 'grouped', 'mentions'],
      ['notifications', 'flat', 'all'],
    ];
    for (const key of keys) qc.setQueryData(key, { pages: [], pageParams: [] });
    applyUserEvent(qc, notification('favourite'));
    for (const key of keys) {
      expect(qc.getQueryState(key)?.isInvalidated, key.join('/')).toBe(true);
      expect(qc.getQueryData<{ pages: unknown[] }>(key)?.pages).toEqual([]);
    }
  });

  it('refreshes follow requests and direct messages only for those notifications', () => {
    const qc = client();
    for (const key of ['followRequestCount', 'conversationUnreadCount']) {
      qc.setQueryData([key], 1);
    }
    const stale = (key: string) => qc.getQueryState([key])?.isInvalidated;

    applyUserEvent(qc, notification('favourite'));
    expect(stale('followRequestCount')).toBe(false);
    expect(stale('conversationUnreadCount')).toBe(false);

    applyUserEvent(qc, notification('mention', { status: status('m', { visibility: 'public' }) }));
    expect(stale('conversationUnreadCount')).toBe(false);

    applyUserEvent(qc, notification('follow_request'));
    applyUserEvent(qc, notification('mention', { status: status('m', { visibility: 'direct' }) }));
    expect(stale('followRequestCount')).toBe(true);
    expect(stale('conversationUnreadCount')).toBe(true);
  });

  it('ignores unknown events and malformed payloads', () => {
    const qc = client();
    qc.setQueryData(['notificationCount'], 1);
    applyUserEvent(qc, event('filters_changed', undefined));
    applyUserEvent(qc, event('update', 'not a status'));
    applyUserEvent(qc, event('notification', null));
    expect(qc.getQueryData(['notificationCount'])).toBe(1);
  });
});

describe('refreshAfterGap', () => {
  it('marks the streamed queries stale', () => {
    const qc = client();
    const keys = [
      ['notificationCount'],
      ['feed', 'home'],
      ['board', 'dnd', '', '', ''],
      ['thread', 'root'],
      ['marker', 'home'],
    ];
    for (const key of keys) qc.setQueryData(key, 1);
    qc.setQueryData(['feed', 'local'], 1);
    qc.setQueryData(['followedTags'], 1);

    refreshAfterGap(qc);

    for (const key of keys) expect(qc.getQueryState(key)?.isInvalidated).toBe(true);
    expect(qc.getQueryState(['feed', 'local'])?.isInvalidated).toBe(false);
    expect(qc.getQueryState(['followedTags'])?.isInvalidated).toBe(false);
  });
});
