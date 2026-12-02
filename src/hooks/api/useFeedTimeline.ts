import { useMemo } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useAuth } from '../../context/AuthContext';
import { useReadClient } from '../useReadClient';
import { requireClient } from '../../utils/client';
import { FEED_PAGE_SIZE } from '../../config';
import { listParams } from './cursor';
import { qk } from './queryKeys';

export type FeedSource = 'home' | 'local' | 'federated';

/** One cached page: the topics kept from a raw page, and the raw cursor. */
export interface FeedPage {
  topics: mastodon.v1.Status[];
  lastId: string | undefined;
}

/**
 * Top-level posts from the home / local / federated timeline, paginated.
 * Local and federated are public reads; home needs a signed-in client.
 * Replies are filtered out so the feed lists only topics.
 *
 * Pagination cursors off the last *raw* status, not the filtered list: on the
 * federated timeline most statuses are replies, so a full page can filter down
 * to zero topics and a filtered-list cursor would stop paging while plenty of
 * topics remain.
 */
export function useFeedTimeline(source: FeedSource) {
  const { client: signedInClient } = useAuth();
  const client = useReadClient();
  const query = useInfiniteQuery({
    queryKey: qk.feed(source),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }): Promise<FeedPage> => {
      const timelines = requireClient(client).v1.timelines;
      const params = listParams(pageParam, FEED_PAGE_SIZE);
      const raw =
        source === 'home'
          ? await timelines.home.list(params)
          : await timelines.public.list({
              ...params,
              ...(source === 'local' ? { local: true } : {}),
            });
      return {
        topics: raw.filter((post) => post.inReplyToId === null),
        lastId: raw.at(-1)?.id,
      };
    },
    getNextPageParam: (page) => page.lastId,
    // Only the home timeline is per-user; a guest's token-less client must not ask for it.
    enabled: !!client && (source !== 'home' || !!signedInClient),
  });

  const pages = query.data?.pages;
  const items = useMemo(() => pages?.flatMap((p) => p.topics) ?? [], [pages]);

  return {
    items,
    isLoading: query.isLoading,
    error: query.error,
    fetchNextPage: query.fetchNextPage,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
  };
}
