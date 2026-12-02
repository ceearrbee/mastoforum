import { useEffect, useMemo, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from './AuthContext';
import { StreamContext } from './StreamContext';
import { applyUserEvent, refreshAfterGap } from '../hooks/api/streamCache';
import { getStreamingUrl } from '../utils/instanceConfig';
import { reportError } from '../utils/telemetry';
import { StreamManager } from '../utils/streamManager';

/**
 * Owns the session's one streaming socket. It stays subscribed to the `user`
 * stream for as long as the user is signed in, feeds those events into the
 * query cache, and refetches after a reconnect. Boards add `hashtag` streams
 * to the same socket through `useBoardStream`.
 */
export default function StreamProvider({ children }: { children: ReactNode }) {
  const { credentials } = useAuth();
  const queryClient = useQueryClient();
  const token = credentials?.token;
  const streamingUrl = credentials ? getStreamingUrl() : null;

  const manager = useMemo(
    () =>
      token && streamingUrl
        ? new StreamManager({
            url: streamingUrl,
            accessToken: token,
            onError: (error) => reportError(error, { source: 'window' }),
          })
        : null,
    [token, streamingUrl],
  );

  useEffect(() => {
    if (!manager) return;
    const stopUser = manager.subscribe({ stream: 'user' }, (event) =>
      applyUserEvent(queryClient, event),
    );
    const stopGap = manager.onReconnect(() => refreshAfterGap(queryClient));
    const retry = () => manager.retryNow();
    window.addEventListener('online', retry);
    return () => {
      window.removeEventListener('online', retry);
      stopGap();
      stopUser();
      manager.close();
    };
  }, [manager, queryClient]);

  return <StreamContext.Provider value={manager}>{children}</StreamContext.Provider>;
}
