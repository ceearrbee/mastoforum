import { useQuery } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useAuth } from '../../context/AuthContext';
import { usePollInterval } from '../../context/StreamContext';
import { requireClient } from '../../utils/client';
import { qk } from './queryKeys';

/**
 * Count of unread direct-message conversations, for the header messages badge.
 * A direct-visibility mention on the stream refreshes it; reads on other devices
 * send no event, so it still polls every 5 minutes while the stream is up.
 */
export function useUnreadConversationCount() {
  const { client } = useAuth();
  const refetchInterval = usePollInterval(60_000, 5 * 60_000);
  return useQuery({
    queryKey: qk.conversationUnreadCount(),
    queryFn: async () => {
      const items = await requireClient(client).v1.conversations.list({ limit: 30 });
      return items.filter((c: mastodon.v1.Conversation) => c.unread).length;
    },
    enabled: !!client,
    staleTime: 30_000,
    refetchInterval,
  });
}
