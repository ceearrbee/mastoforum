import type { mastodon } from 'masto';
import { useAuth } from '../../context/AuthContext';
import { requireClient } from '../../utils/client';
import { useCursorList, type RawPage } from './useCursorList';
import { qk } from './queryKeys';

const PAGE_SIZE = 40;

/** A muted account; `muteExpiresAt` is set only for timed mutes. */
export type MutedAccount = mastodon.v1.Account & {
  muteExpiresAt?: string | null;
};

/** Accounts the signed-in user has muted, paginated. */
export function useMutes() {
  const { client } = useAuth();
  return useCursorList<MutedAccount>({
    queryKey: qk.mutes(),
    fetchPage: (params) =>
      requireClient(client).v1.mutes.list.$raw(params) as PromiseLike<RawPage<MutedAccount>>,
    pageSize: PAGE_SIZE,
    enabled: !!client,
  });
}
