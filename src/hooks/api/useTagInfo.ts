import { useQuery } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useReadClient } from '../useReadClient';
import { requireClient } from '../../utils/client';
import { qk } from './queryKeys';

/** Metadata for a tag; `following` is only present for a signed-in user. */
export function useTagInfo(decodedTag: string) {
  const client = useReadClient();
  return useQuery<mastodon.v1.Tag>({
    queryKey: qk.tagInfo(decodedTag),
    queryFn: () => requireClient(client).v1.tags.$select(decodedTag).fetch(),
    enabled: !!client && !!decodedTag,
    staleTime: 5 * 60_000,
  });
}
