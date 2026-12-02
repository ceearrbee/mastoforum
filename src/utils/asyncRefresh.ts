/**
 * Mastodon 4.4+ fetches missing remote replies in the background after a
 * context request and announces it in a `Mastodon-Async-Refresh` header:
 * `id="<id>", retry=<seconds>, result_count=<n>`.
 */
export const ASYNC_REFRESH_HEADER = 'Mastodon-Async-Refresh';

export interface AsyncRefresh {
  id: string;
  /** Seconds the server asks us to wait before polling. */
  retry: number;
}

/** Parse the header value; null when absent or without an id. */
export function parseAsyncRefresh(value: string | null | undefined): AsyncRefresh | null {
  if (!value) return null;
  const id = /\bid="([^"]+)"/.exec(value)?.[1];
  if (!id) return null;
  const retry = Number(/\bretry=(\d+)/.exec(value)?.[1] ?? 3);
  return { id, retry: retry > 0 ? retry : 3 };
}

/** True while the server is still fetching; any error or other status counts as done. */
export async function isAsyncRefreshRunning(
  instanceUrl: string,
  token: string,
  id: string,
): Promise<boolean> {
  const url = new URL(`/api/v1_alpha/async_refreshes/${encodeURIComponent(id)}`, instanceUrl);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return false;
  const body = (await res.json()) as { async_refresh?: { status?: string } };
  return body.async_refresh?.status === 'running';
}
