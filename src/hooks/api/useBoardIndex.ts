import { useQueries } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useAuth } from '../../context/AuthContext';
import { requireClient } from '../../utils/client';
import { usesToday } from '../../utils/tagUsage';
import { qk } from './queryKeys';

/** Boards that get a newest-topic fetch; one request each, so keep it small. */
export const BOARD_INDEX_LIMIT = 12;
/** Posts scanned per board to find its newest topic (replies are skipped). */
const SCAN_SIZE = 20;

export interface BoardIndexEntry {
  tag: mastodon.v1.Tag;
  /** Posts using the tag today, from the tag's own usage history. */
  usesToday: number;
  newestTopic: mastodon.v1.Status | null;
  isLoading: boolean;
}

/** Newest topic (thread root) on each of the first followed boards. */
export function useBoardIndex(tags: mastodon.v1.Tag[]): BoardIndexEntry[] {
  const { client } = useAuth();
  const shown = tags.slice(0, BOARD_INDEX_LIMIT);
  const results = useQueries({
    queries: shown.map((tag) => ({
      queryKey: qk.boardIndex(tag.name),
      queryFn: async () => {
        const posts = await requireClient(client)
          .v1.timelines.tag.$select(tag.name)
          .list({ limit: SCAN_SIZE });
        return posts.find((post) => post.inReplyToId === null) ?? null;
      },
      enabled: !!client,
      staleTime: 5 * 60_000,
    })),
  });
  return shown.map((tag, i) => ({
    tag,
    usesToday: usesToday(tag),
    newestTopic: results[i]?.data ?? null,
    isLoading: results[i]?.isLoading ?? false,
  }));
}
