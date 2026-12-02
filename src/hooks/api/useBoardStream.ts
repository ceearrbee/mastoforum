import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useStreamManager } from '../../context/StreamContext';
import { applyHashtagEvent } from './streamCache';

/** Receive live topics, edits and replies for a board while it is mounted. */
export function useBoardStream(tag: string): void {
  const manager = useStreamManager();
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!manager || !tag) return;
    return manager.subscribe({ stream: 'hashtag', tag }, (event) =>
      applyHashtagEvent(queryClient, tag, event),
    );
  }, [manager, tag, queryClient]);
}
