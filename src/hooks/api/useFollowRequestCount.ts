import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { usePollInterval } from '../../context/StreamContext';
import { requireClient } from '../../utils/client';
import { qk } from './queryKeys';

/**
 * Number of pending follow requests, for the account-menu badge. A `follow_request`
 * notification on the stream refreshes it; requests handled on another device send
 * no event, so it still polls every 5 minutes while the stream is up.
 */
export function useFollowRequestCount() {
  const { client } = useAuth();
  const refetchInterval = usePollInterval(120_000, 5 * 60_000);
  return useQuery({
    queryKey: qk.followRequestCount(),
    queryFn: async () => {
      const items = await requireClient(client).v1.followRequests.list({ limit: 40 });
      return items.length;
    },
    enabled: !!client,
    staleTime: 60_000,
    refetchInterval,
  });
}
