import { useCallback, useRef } from 'react';

/**
 * One key per compose attempt, reused on retries so the server drops a
 * duplicate post (Mastodon honors `Idempotency-Key` for an hour). Reset after success.
 */
export function useIdempotencyKey(): { current: () => string; reset: () => void } {
  const key = useRef<string | null>(null);
  const current = useCallback(() => (key.current ??= crypto.randomUUID()), []);
  const reset = useCallback(() => {
    key.current = null;
  }, []);
  return { current, reset };
}
