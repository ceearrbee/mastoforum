import type { mastodon } from 'masto';
import { useAuth } from '../../context/AuthContext';
import { requireClient } from '../../utils/client';
import { useCursorList, type RawPage } from './useCursorList';
import { qk } from './queryKeys';

const PAGE_SIZE = 40;

/** Accounts the signed-in user has blocked, paginated by the `Link` header's max_id. */
export function useBlocks() {
  const { client } = useAuth();
  return useCursorList<mastodon.v1.Account>({
    queryKey: qk.blocks(),
    fetchPage: (params) =>
      requireClient(client).v1.blocks.list.$raw(params) as PromiseLike<RawPage<mastodon.v1.Account>>,
    pageSize: PAGE_SIZE,
    enabled: !!client,
  });
}

/** Domains the signed-in user has blocked, paginated by the `Link` header's max_id. */
export function useDomainBlocks() {
  const { client } = useAuth();
  return useCursorList<string>({
    queryKey: qk.domainBlocks(),
    fetchPage: (params) =>
      requireClient(client).v1.domainBlocks.list.$raw(params) as PromiseLike<RawPage<string>>,
    pageSize: PAGE_SIZE,
    enabled: !!client,
  });
}
