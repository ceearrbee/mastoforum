import { useQueries } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { WATCH_REFRESH_LIMIT, WATCH_REFRESH_MS } from '../../config';
import { countUnread, useThreadReadMap } from '../../utils/readState';
import { useRecentThreads } from '../../utils/recentThreads';
import { statusTitle } from '../../utils/status';
import { useWatchedEntries } from '../../utils/watchedThreads';
import { threadQueryOptions } from './useThread';

export interface WatchedThread {
  id: string;
  title: string;
  /** Unread replies, or null until the thread's context has loaded. */
  unread: number | null;
  isError: boolean;
}

/**
 * Watched threads for the left rail. Shares the `['thread', id]` query with the
 * thread page. Only the first WATCH_REFRESH_LIMIT are fetched, each polled every
 * WATCH_REFRESH_MS while the tab is visible and the caller is mounted. The open
 * thread (`openId`) is never fetched here: its page owns that query. The poll stays
 * with the stream open: the user stream carries only followed accounts, so replies
 * from anyone else in a watched thread arrive by polling alone.
 */
export function useWatchedThreads(openId?: string): WatchedThread[] {
  const { client } = useAuth();
  const entries = useWatchedEntries();
  const readMap = useThreadReadMap();
  const recents = useRecentThreads();

  const results = useQueries({
    queries: entries.map(({ id }, index) => ({
      ...threadQueryOptions(client, id),
      // Past the limit the query stays disabled but still reads any cached data.
      enabled: !!client && index < WATCH_REFRESH_LIMIT && id !== openId,
      staleTime: WATCH_REFRESH_MS,
      refetchInterval: WATCH_REFRESH_MS,
      refetchIntervalInBackground: false,
    })),
  });

  return entries.map(({ id, title: storedTitle }, i) => {
    const data = results[i]?.data;
    const isError = results[i]?.isError ?? false;
    const fallback = storedTitle ?? recents.find((t) => t.id === id)?.title;
    return {
      id,
      title: data
        ? statusTitle(data.mainPost)
        : (fallback ?? (isError ? 'Thread unavailable' : 'Loading…')),
      unread: data ? countUnread(readMap[id], data.descendants, data.mainPost.repliesCount) : null,
      isError,
    };
  });
}
