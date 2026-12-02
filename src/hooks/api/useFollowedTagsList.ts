import type { mastodon } from 'masto';
import { useAuth } from '../../context/AuthContext';
import { requireClient } from '../../utils/client';
import { useCursorList, type RawPage } from './useCursorList';
import { qk } from './queryKeys';

const PAGE_SIZE = 40;

/**
 * Tags the signed-in user follows, paginated, for the /tags manager. Separate
 * from the flat `['followedTags']` query the left rail reads.
 */
export function useFollowedTagsList() {
  const { client } = useAuth();
  return useCursorList<mastodon.v1.Tag>({
    queryKey: qk.followedTagsList(),
    fetchPage: (params) =>
      requireClient(client).v1.followedTags.list.$raw(params) as PromiseLike<RawPage<mastodon.v1.Tag>>,
    pageSize: PAGE_SIZE,
    enabled: !!client,
  });
}
