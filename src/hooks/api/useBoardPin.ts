import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { FEATURED_TAGS_LIMIT } from '../../config';
import { requireClient } from '../../utils/client';
import { useFeaturedTags } from './useFeaturedTags';
import { qk } from './queryKeys';

interface Options {
  onError?: (err: unknown) => void;
}

/** Pin state and toggle for one board, backed by the account's featured tags. */
export function useBoardPin(tag: string, { onError }: Options = {}) {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  const featured = useFeaturedTags();
  const match = featured.data?.find((t) => t.name.toLowerCase() === tag.toLowerCase());

  const mutation = useMutation({
    mutationFn: async () => {
      const featuredTags = requireClient(client).v1.featuredTags;
      return match ? featuredTags.$select(match.id).remove() : featuredTags.create({ name: tag });
    },
    // Returned so the mutation stays pending until both lists have refetched.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: qk.featuredTags() }),
        // The tag's own `featuring` flag changes with it.
        queryClient.invalidateQueries({ queryKey: qk.tagInfo(tag) }),
      ]),
    onError,
  });

  return {
    /** False until the list loads, and when the server has no featured tags support. */
    available: featured.data !== undefined,
    pinned: match !== undefined,
    /** The server refuses an 11th featured tag; unpinning stays possible. */
    atLimit: match === undefined && (featured.data?.length ?? 0) >= FEATURED_TAGS_LIMIT,
    isPending: mutation.isPending,
    toggle: () => mutation.mutate(),
  };
}
