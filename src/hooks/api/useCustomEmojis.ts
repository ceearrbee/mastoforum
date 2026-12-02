import { useQuery } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useAuth } from '../../context/AuthContext';
import { requireClient } from '../../utils/client';
import { qk } from './queryKeys';

const CUSTOM_EMOJI_TTL = 60 * 60_000;

/** The instance's custom emoji. Rarely changes, so it is fresh and cached for an hour. */
export function useCustomEmojis() {
  const { client } = useAuth();
  return useQuery<mastodon.v1.CustomEmoji[]>({
    queryKey: qk.customEmojis(),
    queryFn: async () => await requireClient(client).v1.customEmojis.list(),
    enabled: !!client,
    staleTime: CUSTOM_EMOJI_TTL,
    gcTime: CUSTOM_EMOJI_TTL,
  });
}
