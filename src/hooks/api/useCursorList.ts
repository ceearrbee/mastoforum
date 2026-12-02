import { useMemo } from 'react';
import { useInfiniteQuery, type QueryKey } from '@tanstack/react-query';
import { linkNextMaxId, listParams } from './cursor';

/** A raw masto response: the page plus its headers, from `.list.$raw(...)`. */
export interface RawPage<T> {
  data: T[];
  headers: Headers;
}

interface CursorListOptions<T> {
  queryKey: QueryKey;
  /** Fetch one page; receives `{ limit, maxId? }` from `listParams`. */
  fetchPage: (params: { limit: number; maxId?: string }) => PromiseLike<RawPage<T>>;
  pageSize: number;
  enabled?: boolean;
}

/**
 * Infinite list paged by the `Link` header's max_id. Bookmarks, favourites,
 * mutes and follow requests cursor on record ids, so the last item's id is wrong.
 */
export function useCursorList<T>({
  queryKey,
  fetchPage,
  pageSize,
  enabled = true,
}: CursorListOptions<T>) {
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const res = await fetchPage(listParams(pageParam, pageSize));
      return {
        items: res.data,
        nextMaxId: linkNextMaxId(res.headers.get('link')),
      };
    },
    getNextPageParam: (page) => page.nextMaxId,
    enabled,
  });

  const pages = query.data?.pages;
  const items = useMemo(() => pages?.flatMap((p) => p.items) ?? [], [pages]);

  return {
    items,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    fetchNextPage: query.fetchNextPage,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
  };
}
