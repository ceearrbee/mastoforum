import { useQuery } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useReadClient } from '../useReadClient';
import { requireClient } from '../../utils/client';
import { qk } from './queryKeys';

const TRENDS_STALE_TIME = 5 * 60_000;

export type TrendPart = 'tags' | 'posts' | 'links';

export const ALL_TREND_PARTS: readonly TrendPart[] = ['tags', 'posts', 'links'];

/** Trending hashtags; the home panel takes 8, the /explore page asks for the API maximum (20). */
export function useTrendingTags(limit = 8, enabled = true) {
  const client = useReadClient();
  return useQuery<mastodon.v1.Tag[]>({
    queryKey: qk.trendingTags(limit),
    queryFn: async () => await requireClient(client).v1.trends.tags.list({ limit }),
    enabled: !!client && enabled,
    staleTime: TRENDS_STALE_TIME,
  });
}

/**
 * Instance discovery trends — tags, posts and links — as three independent
 * queries so a consumer can show whichever the instance exposes and surface a
 * partial error without losing the rest. Shared so the home panel (and any
 * future discovery surface) reuses one cache entry per trend kind. `parts`
 * limits which kinds are fetched, so a tags-only side column asks for tags alone.
 */
export function useTrends(parts: readonly TrendPart[] = ALL_TREND_PARTS) {
  const client = useReadClient();
  const enabled = (part: TrendPart) => !!client && parts.includes(part);

  const tags = useTrendingTags(8, parts.includes('tags'));

  const statuses = useQuery<mastodon.v1.Status[]>({
    queryKey: qk.trendingStatuses(),
    queryFn: async () => await requireClient(client).v1.trends.statuses.list({ limit: 5 }),
    enabled: enabled('posts'),
    staleTime: TRENDS_STALE_TIME,
  });

  const links = useQuery<mastodon.v1.TrendLink[]>({
    queryKey: qk.trendingLinks(),
    queryFn: async () => await requireClient(client).v1.trends.links.list({ limit: 5 }),
    enabled: enabled('links'),
    staleTime: TRENDS_STALE_TIME,
  });

  return { tags, statuses, links };
}
