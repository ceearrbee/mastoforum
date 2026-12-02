import { afterEach, describe, expect, it, vi } from 'vitest';
import { isAsyncRefreshRunning, parseAsyncRefresh } from './asyncRefresh';

describe('parseAsyncRefresh', () => {
  it('reads id and retry', () => {
    expect(parseAsyncRefresh('id="ImNvbnRleHQ6MTE", retry=5, result_count=2')).toEqual({
      id: 'ImNvbnRleHQ6MTE',
      retry: 5,
    });
  });

  it('defaults retry to 3 seconds', () => {
    expect(parseAsyncRefresh('id="abc"')).toEqual({ id: 'abc', retry: 3 });
  });

  it('returns null without a header or an id', () => {
    expect(parseAsyncRefresh(null)).toBeNull();
    expect(parseAsyncRefresh('retry=5')).toBeNull();
  });
});

describe('isAsyncRefreshRunning', () => {
  afterEach(() => vi.unstubAllGlobals());

  const stub = (ok: boolean, body: unknown) =>
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok, json: async () => body })));

  it('is true while the server reports running', async () => {
    stub(true, { async_refresh: { status: 'running' } });
    await expect(isAsyncRefreshRunning('https://a.example', 't', 'x')).resolves.toBe(true);
    expect(vi.mocked(fetch).mock.calls[0][0].toString()).toBe(
      'https://a.example/api/v1_alpha/async_refreshes/x',
    );
  });

  it('is false once finished or on an error status', async () => {
    stub(true, { async_refresh: { status: 'finished' } });
    await expect(isAsyncRefreshRunning('https://a.example', 't', 'x')).resolves.toBe(false);
    stub(false, {});
    await expect(isAsyncRefreshRunning('https://a.example', 't', 'x')).resolves.toBe(false);
  });
});
