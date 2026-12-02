import { useSyncExternalStore } from 'react';

/** True when `query` matches; false where `matchMedia` does not exist (jsdom, SSR). */
export function useMediaQuery(query: string, ssrDefault = false): boolean {
  return useSyncExternalStore(
    (callback) => {
      if (typeof window.matchMedia !== 'function') {
        return () => {
          // Nothing was subscribed.
        };
      }
      const mq = window.matchMedia(query);
      mq.addEventListener('change', callback);
      return () => mq.removeEventListener('change', callback);
    },
    () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches,
    () => ssrDefault,
  );
}
