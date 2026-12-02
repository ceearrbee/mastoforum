import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useAuth } from '../../context/AuthContext';
import { requireClient } from '../../utils/client';
import { qk } from './queryKeys';

/** The signed-in user's own featured (pinned) profile tags. */
export function useFeaturedTags() {
  const { client } = useAuth();
  return useQuery<mastodon.v1.FeaturedTag[]>({
    queryKey: qk.featuredTags(),
    queryFn: async () => await requireClient(client).v1.featuredTags.list(),
    enabled: !!client,
  });
}

/**
 * Pin or unpin a tag on your profile. Refreshes your featured-tag list and the
 * per-account cache Profile reads.
 */
export function useFeaturedTagActions(onError?: (err: unknown, action: 'pin' | 'unpin') => void) {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: qk.featuredTags() });
    queryClient.invalidateQueries({ queryKey: qk.accountFeaturedTagsAll() });
  };

  const pin = useMutation({
    mutationFn: (name: string) => requireClient(client).v1.featuredTags.create({ name }),
    onSuccess: refresh,
    onError: (err) => onError?.(err, 'pin'),
  });
  const unpin = useMutation({
    mutationFn: (id: string) => requireClient(client).v1.featuredTags.$select(id).remove(),
    onSuccess: refresh,
    onError: (err) => onError?.(err, 'unpin'),
  });
  return { pin, unpin };
}
