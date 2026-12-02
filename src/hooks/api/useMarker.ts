import { useCallback, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { activeInstanceUrl } from '../../utils/auth';
import { requireClient } from '../../utils/client';
import {
  createMarkerWriter,
  fetchServerMarker,
  laterId,
  saveLocalMarker,
  useLocalMarker,
  type MarkerTimeline,
} from '../../utils/markers';
import { qk } from './queryKeys';

/** Quiet time before a marker write reaches the server. */
const WRITE_DELAY_MS = 2_000;

/**
 * Read position for the `home` or `notifications` timeline, synced through the
 * server's markers so other devices see it. The position is the newer of the
 * server marker and a local copy, so it still works when the server has no
 * markers API. `advance` only moves forward; server writes are debounced.
 */
export function useMarker(timeline: MarkerTimeline) {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  const local = useLocalMarker(timeline);

  const server = useQuery({
    queryKey: qk.marker(timeline),
    queryFn: () => fetchServerMarker(requireClient(client), timeline),
    enabled: !!client,
    staleTime: 30_000,
    retry: false,
  });

  const writer = useMemo(() => {
    const instance = activeInstanceUrl();
    return createMarkerWriter(async (id) => {
      await requireClient(client).v1.markers.create({
        [timeline]: { lastReadId: id },
      });
      // A write acknowledged after a switch or logout must not seed the next session's cache.
      if (activeInstanceUrl() !== instance) return;
      queryClient.setQueryData<string | null>(qk.marker(timeline), (prev) => laterId(prev, id));
    }, WRITE_DELAY_MS);
  }, [client, timeline, queryClient]);

  const serverId = server.data;
  useEffect(() => writer.noteServer(serverId), [writer, serverId]);
  // Leaving the page (or switching account) sends the queued write at once.
  useEffect(
    () => () => {
      void writer.flush();
    },
    [writer],
  );

  const advance = useCallback(
    (id: string) => {
      const moved = saveLocalMarker(timeline, id);
      writer.schedule(id);
      // The badge count reads the same marker, so recount as soon as it moves.
      if (moved && timeline === 'notifications') {
        void queryClient.invalidateQueries({ queryKey: qk.notificationCount() });
      }
    },
    [timeline, writer, queryClient],
  );

  return {
    lastReadId: laterId(serverId, local),
    /** False until the server marker has loaded (or failed), so a baseline is not taken too early. */
    ready: !server.isPending,
    advance,
  };
}
