import { useEffect, useEffectEvent, type RefObject } from 'react';
import { newestId } from '../utils/markers';

/**
 * Reports the newest `data-seen-id` among the list's rows that are on screen
 * while the tab is visible. The list is re-scanned whenever `rows` changes, so
 * rows added by a refetch are watched too. A row that is off screen is never
 * reported, which keeps a notification that arrives while the reader is
 * further down the page unread until they scroll back up to it.
 */
export function useSeenRows(
  listRef: RefObject<HTMLElement | null>,
  rows: unknown,
  onSeen: (id: string) => void,
  enabled = true,
): void {
  const report = useEffectEvent(onSeen);

  useEffect(() => {
    const list = listRef.current;
    if (!enabled || !list || typeof IntersectionObserver === 'undefined') return;
    const onScreen = new Set<string>();
    const flush = () => {
      if (document.visibilityState !== 'visible') return;
      const newest = newestId([...onScreen]);
      if (newest) report(newest);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          const id = (target as HTMLElement).dataset.seenId;
          if (!id) continue;
          if (isIntersecting) onScreen.add(id);
          else onScreen.delete(id);
        }
        flush();
      },
      { threshold: 0.5 },
    );
    list.querySelectorAll('[data-seen-id]').forEach((row) => observer.observe(row));
    // Rows already on screen while the tab was hidden produce no new entry.
    document.addEventListener('visibilitychange', flush);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      observer.disconnect();
    };
  }, [listRef, rows, enabled]);
}
