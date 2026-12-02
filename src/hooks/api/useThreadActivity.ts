import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import type { ThreadData } from './useThread';
import { newestReply, type ActivityLookup } from '../../utils/sortPosts';
import { qk } from './queryKeys';

/** Newest reply in a thread's cached context, or undefined when it is not cached. */
export type LastReplyLookup = (statusId: string) => mastodon.v1.Status | undefined;

/** Reads the cache of threads already opened (and replies merged from streaming). */
export function useLastReply(): LastReplyLookup {
  const queryClient = useQueryClient();
  return useCallback(
    (statusId: string) => {
      const data = queryClient.getQueryData<ThreadData>(qk.thread(statusId));
      return data ? newestReply(data.descendants) : undefined;
    },
    [queryClient],
  );
}

/** Newest reply time in a thread's cached context, for the "Latest activity" sort. */
export function useThreadActivity(): ActivityLookup {
  const lastReply = useLastReply();
  return useCallback(
    (statusId: string) => {
      const reply = lastReply(statusId);
      return reply ? new Date(reply.createdAt).getTime() : undefined;
    },
    [lastReply],
  );
}
