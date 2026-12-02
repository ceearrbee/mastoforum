import { useQuery } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useAuth } from '../../context/AuthContext';
import { usePollInterval } from '../../context/StreamContext';
import { requireClient } from '../../utils/client';
import { compareIds } from '../../utils/ids';
import { fetchServerMarker, getLocalMarker, laterId } from '../../utils/markers';
import { qk } from './queryKeys';

/**
 * Count of notifications newer than the user's last-read marker, for the header
 * badge. The stream bumps it on each `notification` event. Marker changes from
 * other devices send no event, so it still polls every 5 minutes while the
 * stream is up and every minute while it is down. Shared so any header/badge
 * consumer reads one cache entry instead of re-declaring the query.
 */
export function useNotificationCount() {
  const { client } = useAuth();
  const refetchInterval = usePollInterval(60_000, 5 * 60_000);
  return useQuery({
    queryKey: qk.notificationCount(),
    queryFn: async () => {
      const c = requireClient(client);
      const items = await c.v1.notifications.list({ limit: 30 });
      const server = await fetchServerMarker(c, 'notifications').catch(() => null);
      const lastRead = laterId(server, getLocalMarker('notifications'));
      if (!lastRead) return items.length;
      return items.filter((n: mastodon.v1.Notification) => compareIds(n.id, lastRead) > 0).length;
    },
    enabled: !!client,
    staleTime: 30_000,
    refetchInterval,
  });
}
