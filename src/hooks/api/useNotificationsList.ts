import { useMemo } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useAuth } from '../../context/AuthContext';
import { httpStatus } from '../../utils/apiErrors';
import { activeInstanceUrl } from '../../utils/auth';
import { requireClient } from '../../utils/client';
import { supportsGroupedNotifications } from '../../utils/instanceConfig';
import {
  GROUPED_TYPES,
  groupsCursor,
  mergePages,
  rowFromNotification,
  rowsFromGroups,
  type NotificationFilter,
  type NotificationRow,
} from '../../utils/notifications';
import { qk } from './queryKeys';

const PAGE_SIZE = 40;

export interface NotificationsPage {
  rows: NotificationRow[];
  /** `max_id` for the next page, when there may be one. */
  cursor?: string;
}

/** Instances whose v2 endpoint answered "missing" this session; they stay on v1 afterwards. */
const groupedRejected = new Set<string>();

/** True when this server should be asked for grouped notifications (v2). */
export function useGroupedNotifications(): boolean {
  return supportsGroupedNotifications() && !groupedRejected.has(activeInstanceUrl() ?? '');
}

// masto's group-type union collapses to three members, so v2 type lists are cast.
const asGroupTypes = (types: readonly mastodon.v1.NotificationType[]) =>
  types as readonly mastodon.v1.NotificationGroupType[];

const isEndpointMissing = (err: unknown) => [404, 405, 501].includes(httpStatus(err) ?? 0);

/**
 * One page of notifications as rows. Mastodon 4.3+ gets `/api/v2/notifications`,
 * which merges favourites, boosts and follows into groups; other servers, and a
 * server that turns out not to have v2, get the flat v1 list.
 */
export async function fetchNotificationsPage(
  client: mastodon.rest.Client,
  filter: NotificationFilter,
  grouped: boolean,
  maxId?: string,
): Promise<NotificationsPage> {
  // masto drops undefined values from the query string.
  const { types, excludeTypes } = filter;
  if (grouped) {
    try {
      const results = await client.v2.notifications.list({
        limit: PAGE_SIZE,
        maxId,
        types: types && asGroupTypes(types),
        excludeTypes: excludeTypes && asGroupTypes(excludeTypes),
        groupedTypes: asGroupTypes(GROUPED_TYPES),
      });
      return { rows: rowsFromGroups(results), cursor: groupsCursor(results) };
    } catch (err) {
      if (!isEndpointMissing(err)) throw err;
      groupedRejected.add(activeInstanceUrl() ?? '');
    }
  }
  const items = await client.v1.notifications.list({ limit: PAGE_SIZE, maxId, types, excludeTypes });
  return { rows: items.map(rowFromNotification), cursor: items.at(-1)?.id };
}

/** The signed-in user's notifications for one filter, newest first, grouped where the server can. */
export function useNotificationsList(filter: NotificationFilter) {
  const { client } = useAuth();
  const grouped = useGroupedNotifications();
  const query = useInfiniteQuery({
    queryKey: qk.notifications(grouped, filter.key),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      fetchNotificationsPage(requireClient(client), filter, grouped, pageParam),
    getNextPageParam: (last) => last.cursor,
    enabled: !!client,
  });
  const items = useMemo(
    () => mergePages(query.data?.pages.map((p) => p.rows) ?? []),
    [query.data],
  );
  return {
    items,
    isLoading: query.isLoading,
    error: query.error,
    fetchNextPage: query.fetchNextPage,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
  };
}
