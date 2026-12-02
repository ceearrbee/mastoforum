import { useEffect, useRef, useState } from 'react';
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useAuth } from '../../context/AuthContext';
import { useReadClient } from '../useReadClient';
import { requireClient } from '../../utils/client';
import { errorMessage } from '../../utils/apiErrors';
import {
  ASYNC_REFRESH_HEADER,
  isAsyncRefreshRunning,
  parseAsyncRefresh,
  type AsyncRefresh,
} from '../../utils/asyncRefresh';
import type { StatusAction } from '../../components/PostCard';
import { qk } from './queryKeys';

export interface ThreadData {
  mainPost: mastodon.v1.Status;
  ancestors: mastodon.v1.Status[];
  descendants: mastodon.v1.Status[];
}

/**
 * Fetch a status with its context. `refreshHeader` is the async-refresh header,
 * readable only when the server lists it in Access-Control-Expose-Headers.
 */
async function fetchThreadData(
  client: mastodon.rest.Client,
  id: string,
): Promise<{ data: ThreadData; refreshHeader: string | null }> {
  const sel = client.v1.statuses.$select(id);
  const [status, contextResponse] = await Promise.all([sel.fetch(), sel.context.fetch.$raw()]);
  const context = contextResponse.data;
  return {
    data: { mainPost: status, ancestors: context.ancestors, descendants: context.descendants },
    refreshHeader: contextResponse.headers.get(ASYNC_REFRESH_HEADER),
  };
}

/**
 * The one definition of the `qk.thread(id)` query, shared by the thread page
 * and the left rail so any observer that fetches it runs the same function.
 */
export function threadQueryOptions(
  client: mastodon.rest.Client | null | undefined,
  id: string,
  onRefreshHeader?: (header: string | null) => void,
) {
  return queryOptions({
    queryKey: qk.thread(id),
    queryFn: async (): Promise<ThreadData> => {
      const { data, refreshHeader } = await fetchThreadData(requireClient(client), id);
      onRefreshHeader?.(refreshHeader);
      return data;
    },
  });
}

interface UseThreadOptions {
  /** Called with the deleted root post, so the caller can navigate away. */
  onRootDeleted: (post: mastodon.v1.Status) => void;
}

/**
 * Fold a streamed status into cached thread data: an edit to a post already in
 * view replaces it in place; a new reply to the main post or one of its
 * descendants is appended. A reply to an ancestor is dropped: the context
 * endpoint never lists it under this post, and the page redirects to the root,
 * so appending it would put it under the wrong parent.
 */
export function mergeStreamedStatus(prev: ThreadData, status: mastodon.v1.Status): ThreadData {
  const known = new Set<string>([
    prev.mainPost.id,
    ...prev.ancestors.map((p) => p.id),
    ...prev.descendants.map((p) => p.id),
  ]);
  if (known.has(status.id)) {
    const swap = (p: mastodon.v1.Status) => (p.id === status.id ? status : p);
    return {
      mainPost: swap(prev.mainPost),
      ancestors: prev.ancestors.map(swap),
      descendants: prev.descendants.map(swap),
    };
  }
  const parent = status.inReplyToId;
  const repliesBelowMain =
    parent !== null && (parent === prev.mainPost.id || prev.descendants.some((p) => p.id === parent));
  return repliesBelowMain ? { ...prev, descendants: [...prev.descendants, status] } : prev;
}

/** Apply an optimistic favourite/boost/bookmark toggle to one post in the thread. */
function applyOptimisticAction(
  prev: ThreadData,
  postId: string,
  action: StatusAction,
): ThreadData {
  const mutate = (p: mastodon.v1.Status): mastodon.v1.Status => {
    if (p.id !== postId) return p;
    switch (action) {
      case 'favourite':
        return { ...p, favourited: true, favouritesCount: p.favouritesCount + 1 };
      case 'unfavourite':
        return { ...p, favourited: false, favouritesCount: Math.max(0, p.favouritesCount - 1) };
      case 'bookmark':
        return { ...p, bookmarked: true };
      case 'unbookmark':
        return { ...p, bookmarked: false };
      case 'reblog':
        return { ...p, reblogged: true, reblogsCount: p.reblogsCount + 1 };
      case 'unreblog':
        return { ...p, reblogged: false, reblogsCount: Math.max(0, p.reblogsCount - 1) };
    }
  };
  return {
    mainPost: mutate(prev.mainPost),
    ancestors: prev.ancestors.map(mutate),
    descendants: prev.descendants.map(mutate),
  };
}

/** Polls at most this many times (about 30 s at the usual retry) before giving up. */
const MAX_REFRESH_POLLS = 8;

/**
 * Wait out a server-side reply fetch (Mastodon 4.4+), then refetch the thread.
 * Returns true while the server is still fetching.
 */
function useAsyncContextRefresh(
  refresh: AsyncRefresh | null,
  credentials: { url: string; token: string } | null | undefined,
  onFinished: () => void,
): boolean {
  const [running, setRunning] = useState(false);
  // A refetch can repeat the same header; poll each refresh id once.
  const handled = useRef(new Set<string>());
  const finishedRef = useRef(onFinished);
  useEffect(() => {
    finishedRef.current = onFinished;
  });

  useEffect(() => {
    if (!refresh || !credentials || handled.current.has(refresh.id)) return;
    handled.current.add(refresh.id);
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setRunning(true);

    const poll = (attempt: number) => {
      timer = setTimeout(async () => {
        const still = await isAsyncRefreshRunning(
          credentials.url,
          credentials.token,
          refresh.id,
        ).catch(() => false);
        if (cancelled) return;
        if (still && attempt + 1 < MAX_REFRESH_POLLS) {
          poll(attempt + 1);
          return;
        }
        setRunning(false);
        finishedRef.current();
      }, refresh.retry * 1000);
    };
    poll(0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      setRunning(false);
    };
  }, [refresh, credentials]);

  return running;
}

/**
 * Owns all data + cache concerns for a thread: the status/context query (live
 * stream updates reach its cache through the shared stream, see streamCache.ts),
 * and optimistic favourite/boost/bookmark/mute/delete mutations with rollback.
 * The component is left with only UI, keyboard, and read-state concerns.
 */
export function useThread(id: string | undefined, { onRootDeleted }: UseThreadOptions) {
  const queryClient = useQueryClient();
  const { client, credentials } = useAuth();
  // The thread itself is a public read; every action below needs the signed-in client.
  const readClient = useReadClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [asyncRefresh, setAsyncRefresh] = useState<AsyncRefresh | null>(null);

  const query = useQuery({
    ...threadQueryOptions(readClient, id!, (header) => setAsyncRefresh(parseAsyncRefresh(header))),
    enabled: !!readClient && !!id,
  });

  const isFetchingRemoteReplies = useAsyncContextRefresh(asyncRefresh, credentials, () =>
    queryClient.invalidateQueries({ queryKey: qk.thread(id) }),
  );

  const muteMutation = useMutation({
    mutationFn: async () => {
      const threadData = queryClient.getQueryData<ThreadData>(qk.thread(id));
      if (!threadData) return;
      const sel = requireClient(client).v1.statuses.$select(id!);
      return threadData.mainPost.muted ? sel.unmute() : sel.mute();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.thread(id) }),
    onError: (err: unknown) =>
      setActionError(errorMessage(err, 'Failed to toggle mute')),
  });

  const handleAction = async (postId: string, action: StatusAction) => {
    const snapshot = queryClient.getQueryData<ThreadData>(qk.thread(id));
    queryClient.setQueryData<ThreadData>(qk.thread(id), (prev) =>
      prev ? applyOptimisticAction(prev, postId, action) : prev,
    );
    try {
      const sel = requireClient(client).v1.statuses.$select(postId);
      // masto's client is a Proxy that returns `undefined` for `call`/`apply`/`bind`
      // (they're reserved), so `fn.call(sel)` throws "fn.call is not a function".
      // The proxy's apply trap ignores `this`, so invoke the action directly.
      await (sel[action] as () => Promise<mastodon.v1.Status>)();
    } catch (err: unknown) {
      queryClient.setQueryData(qk.thread(id), snapshot);
      setActionError(errorMessage(err, `Failed to ${action}`));
    }
  };

  const deleteMutation = useMutation({
    mutationFn: async (post: mastodon.v1.Status) => requireClient(client).v1.statuses.$select(post.id).remove(),
    onSuccess: (_, post) => {
      if (post.id === id) {
        onRootDeleted(post);
      } else {
        queryClient.invalidateQueries({ queryKey: qk.thread(id) });
      }
    },
    onError: (err: unknown) =>
      setActionError(errorMessage(err, 'Delete failed')),
  });

  const syncRemoteMutation = useMutation({
    mutationFn: async () => {
      const threadData = queryClient.getQueryData<ThreadData>(qk.thread(id));
      if (!threadData?.mainPost?.uri) return;
      await requireClient(client).v2.search.list({
        q: threadData.mainPost.uri,
        resolve: true,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.thread(id) });
    },
    onError: (err: unknown) =>
      setActionError(errorMessage(err, 'Failed to sync remote replies')),
  });

  return {
    threadData: query.data,
    isLoading: query.isLoading,
    error: query.error,
    actionError,
    setActionError,
    handleAction,
    muteMutation,
    deleteMutation,
    syncRemoteMutation,
    isFetchingRemoteReplies,
  };
}
