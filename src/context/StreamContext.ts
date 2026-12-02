import { createContext, useCallback, useContext, useSyncExternalStore } from 'react';
import type { StreamManager } from '../utils/streamManager';

/** The session's shared streaming socket; null when signed out or the server has no streaming URL. */
export const StreamContext = createContext<StreamManager | null>(null);

export function useStreamManager(): StreamManager | null {
  return useContext(StreamContext);
}

function ignore(): void {
  /* no manager, so nothing to unsubscribe from */
}

/** True while the shared socket is open and delivering events. */
export function useStreamUp(): boolean {
  const manager = useStreamManager();
  const subscribe = useCallback(
    (notify: () => void) => (manager ? manager.onStatus(notify) : ignore),
    [manager],
  );
  return useSyncExternalStore(
    subscribe,
    () => manager?.status === 'open',
    () => false,
  );
}

/**
 * Refetch interval for a count that the stream keeps fresh: `downMs` while the
 * stream is down or absent, `upMs` (default: never) while it is open.
 */
export function usePollInterval(downMs: number, upMs: number | false = false): number | false {
  return useStreamUp() ? upMs : downMs;
}
