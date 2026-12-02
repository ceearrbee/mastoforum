import type { mastodon } from 'masto';
import { useAuth } from '../../context/AuthContext';
import { requireClient } from '../../utils/client';
import { useCursorList } from './useCursorList';
import { qk } from './queryKeys';

const PAGE_SIZE = 20;

/** The signed-in user's favourited posts, paginated. */
export function useFavourites() {
  const { client } = useAuth();
  return useCursorList<mastodon.v1.Status>({
    queryKey: qk.favourites(),
    fetchPage: (params) => requireClient(client).v1.favourites.list.$raw(params),
    pageSize: PAGE_SIZE,
    enabled: !!client,
  });
}
