import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  base64Url,
  beginGuestBrowsing,
  buildPkceChallenge,
  endGuestBrowsing,
  getGuestInstance,
  getMastodonCredentials,
  handleMastodonCallback,
  listAccounts,
  logoutMastodon,
  migrateLegacyAccount,
  normaliseInstanceUrl,
  switchActiveAccount,
} from './auth';

const activeInstance = () => localStorage.getItem('mastoforum_active_instance');

describe('normaliseInstanceUrl', () => {
  it('prepends https when scheme missing', () => {
    expect(normaliseInstanceUrl('mastodon.social')).toBe('https://mastodon.social');
  });

  it('preserves explicit http scheme', () => {
    expect(normaliseInstanceUrl('http://localhost:3000')).toBe('http://localhost:3000');
  });

  it('trims whitespace and trailing slashes', () => {
    expect(normaliseInstanceUrl('  https://example.com/// ')).toBe('https://example.com');
  });

  it('rejects empty input', () => {
    expect(() => normaliseInstanceUrl('   ')).toThrow();
  });

  it('reduces the input to its origin, dropping path, query and hash', () => {
    expect(normaliseInstanceUrl('https://example.com/some/path?x=1#frag')).toBe('https://example.com');
    expect(normaliseInstanceUrl('example.com/@user')).toBe('https://example.com');
  });

  it('drops embedded credentials and keeps a custom port', () => {
    expect(normaliseInstanceUrl('https://user:pw@example.com:8443/x')).toBe('https://example.com:8443');
  });

  it('rejects http for non-local hosts', () => {
    expect(() => normaliseInstanceUrl('http://mastodon.social')).toThrow(/https/i);
  });

  it('allows http for localhost and loopback addresses', () => {
    expect(normaliseInstanceUrl('http://localhost:3000/x')).toBe('http://localhost:3000');
    expect(normaliseInstanceUrl('http://127.0.0.1:3000')).toBe('http://127.0.0.1:3000');
  });

  it('rejects other schemes and unparseable input', () => {
    expect(() => normaliseInstanceUrl('ftp://example.com')).toThrow();
    expect(() => normaliseInstanceUrl('javascript:alert(1)')).toThrow();
    expect(() => normaliseInstanceUrl('https://')).toThrow();
  });
});

describe('base64Url', () => {
  it('produces url-safe output with no padding', () => {
    const bytes = new Uint8Array([0xff, 0xfe, 0xfd, 0xfc]);
    const out = base64Url(bytes);
    expect(out).not.toContain('=');
    expect(out).not.toContain('+');
    expect(out).not.toContain('/');
  });
});

describe('buildPkceChallenge', () => {
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';

  const EXPECTED = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

  it('uses S256 with the native digest in a secure context', async () => {
    const { challenge, method } = await buildPkceChallenge(verifier);
    expect(method).toBe('S256');
    expect(challenge).toBe(EXPECTED);
  });

  it('stays S256 via the JS SHA-256 fallback when crypto.subtle is unavailable', async () => {
    // Simulate an insecure context (plain HTTP): getRandomValues stays, subtle is gone.
    vi.stubGlobal('crypto', {
      getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto),
    });
    try {
      const { challenge, method } = await buildPkceChallenge(verifier);
      expect(method).toBe('S256');
      expect(challenge).toBe(EXPECTED);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('handleMastodonCallback', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('rejects when state does not match', async () => {
    sessionStorage.setItem('masto_oauth_state', 'expected');
    sessionStorage.setItem('masto_code_verifier', 'v');
    sessionStorage.setItem('masto_pending_instance', 'https://example.com');
    sessionStorage.setItem('masto_pending_client_id', 'c');
    await expect(handleMastodonCallback('code', 'tampered')).rejects.toThrow(/state mismatch/i);
  });

  it('rejects when state is missing', async () => {
    await expect(handleMastodonCallback('code', 'whatever')).rejects.toThrow(/state mismatch/i);
  });

  it('exchanges code for token when state matches', async () => {
    sessionStorage.setItem('masto_oauth_state', 's');
    sessionStorage.setItem('masto_code_verifier', 'v');
    sessionStorage.setItem('masto_pending_instance', 'https://example.com');
    sessionStorage.setItem('masto_pending_client_id', 'c');

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/oauth/token')) {
        return new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 });
      }
      if (url.endsWith('/api/v2/instance')) {
        return new Response(JSON.stringify({ configuration: {} }), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    await handleMastodonCallback('code', 's');

    expect(listAccounts()[0]).toMatchObject({ url: 'https://example.com', token: 'tok' });
    expect(activeInstance()).toBe('https://example.com');
    // The token lives only in the accounts map, not in a legacy mirror key.
    expect(localStorage.getItem('masto_access_token')).toBeNull();
    expect(localStorage.getItem('masto_instance')).toBeNull();
    // PKCE state and verifier are cleared after success.
    expect(sessionStorage.getItem('masto_oauth_state')).toBeNull();
    expect(sessionStorage.getItem('masto_code_verifier')).toBeNull();
    // token-exchange request used PKCE verifier, not client secret.
    const init = fetchMock.mock.calls[0][1];
    const body = JSON.parse(String(init?.body));
    expect(body.code_verifier).toBe('v');
    expect(body.client_secret).toBeUndefined();
  });

  it('includes the client_secret in token exchange for confidential clients', async () => {
    sessionStorage.setItem('masto_oauth_state', 's');
    sessionStorage.setItem('masto_code_verifier', 'v');
    sessionStorage.setItem('masto_pending_instance', 'https://mstdn.example');
    sessionStorage.setItem('masto_pending_client_id', 'cid');
    sessionStorage.setItem('masto_pending_client_secret', 'shh');

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/oauth/token')) {
        return new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 });
      }
      if (url.endsWith('/api/v2/instance')) {
        return new Response(JSON.stringify({ configuration: {} }), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    await handleMastodonCallback('code', 's');

    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.client_id).toBe('cid');
    expect(body.client_secret).toBe('shh');
    expect(body.code_verifier).toBe('v');
    // The secret is persisted on the account and the pending copy is cleared.
    expect(listAccounts()[0].clientSecret).toBe('shh');
    expect(localStorage.getItem('masto_client_secret')).toBeNull();
    expect(sessionStorage.getItem('masto_pending_client_secret')).toBeNull();
  });

  it('fails with a clear message when the browser refuses to store the login', async () => {
    sessionStorage.setItem('masto_oauth_state', 's');
    sessionStorage.setItem('masto_code_verifier', 'v');
    sessionStorage.setItem('masto_pending_instance', 'https://example.com');
    sessionStorage.setItem('masto_pending_client_id', 'c');
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input) =>
        String(input).endsWith('/oauth/token')
          ? new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 })
          : new Response('{}', { status: 404 }),
      ),
    );
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });

    await expect(handleMastodonCallback('code', 's')).rejects.toThrow(/could not save your login/i);
    vi.restoreAllMocks();
    expect(listAccounts()).toEqual([]);
  });
});

describe('migrateLegacyAccount', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('promotes legacy single-account keys into the accounts map', () => {
    localStorage.setItem('masto_instance', 'https://example.social');
    localStorage.setItem('masto_access_token', 'tok');
    localStorage.setItem('masto_client_id', 'cid');
    localStorage.setItem('masto_instance_config', '{"statuses":{}}');

    migrateLegacyAccount();

    const accounts = listAccounts();
    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({
      url: 'https://example.social',
      token: 'tok',
      clientId: 'cid',
    });
    expect(activeInstance()).toBe('https://example.social');
  });

  it('moves the legacy token and client secret into the map and deletes the legacy keys', () => {
    localStorage.setItem('masto_instance', 'https://example.social');
    localStorage.setItem('masto_access_token', 'tok');
    localStorage.setItem('masto_client_id', 'cid');
    localStorage.setItem('masto_client_secret', 'shh');

    migrateLegacyAccount();

    expect(listAccounts()[0]).toMatchObject({ token: 'tok', clientId: 'cid', clientSecret: 'shh' });
    for (const key of ['masto_instance', 'masto_access_token', 'masto_client_id', 'masto_client_secret']) {
      expect(localStorage.getItem(key)).toBeNull();
    }
    expect(getMastodonCredentials()).toEqual({ url: 'https://example.social', token: 'tok' });
  });

  it('is idempotent — running twice keeps a single entry', () => {
    localStorage.setItem('masto_instance', 'https://example.social');
    localStorage.setItem('masto_access_token', 'tok');
    localStorage.setItem('masto_client_id', 'cid');

    migrateLegacyAccount();
    migrateLegacyAccount();

    expect(listAccounts()).toHaveLength(1);
  });

  it('does nothing when no legacy credentials are present', () => {
    migrateLegacyAccount();
    expect(listAccounts()).toHaveLength(0);
    expect(activeInstance()).toBeNull();
  });

  it('preserves an existing account already in the map', () => {
    localStorage.setItem(
      'mastoforum_accounts',
      JSON.stringify({ 'https://a.social': { url: 'https://a.social', token: 'a', clientId: 'ca' } }),
    );
    localStorage.setItem('mastoforum_active_instance', 'https://a.social');
    // Legacy keys point at a *different* account.
    localStorage.setItem('masto_instance', 'https://b.social');
    localStorage.setItem('masto_access_token', 'b');
    localStorage.setItem('masto_client_id', 'cb');

    migrateLegacyAccount();

    const urls = listAccounts().map((a) => a.url).sort();
    expect(urls).toEqual(['https://a.social', 'https://b.social']);
    expect(activeInstance()).toBe('https://a.social');
  });
});

describe('migrateLegacyAccount with refused writes', () => {
  it('keeps the legacy keys, and so the token, when the accounts map cannot be saved', () => {
    localStorage.clear();
    localStorage.setItem('masto_instance', 'https://example.social');
    localStorage.setItem('masto_access_token', 'tok');
    localStorage.setItem('masto_client_id', 'cid');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });

    expect(() => migrateLegacyAccount()).not.toThrow();
    vi.restoreAllMocks();

    expect(localStorage.getItem('masto_access_token')).toBe('tok');
    expect(localStorage.getItem('masto_instance')).toBe('https://example.social');
    expect(listAccounts()).toEqual([]);
  });
});

describe('switchActiveAccount', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('points the active instance at the chosen account without writing legacy keys', () => {
    localStorage.setItem(
      'mastoforum_accounts',
      JSON.stringify({
        'https://a.social': { url: 'https://a.social', token: 'a', clientId: 'ca', instanceConfig: '{"x":1}' },
        'https://b.social': { url: 'https://b.social', token: 'b', clientId: 'cb' },
      }),
    );
    localStorage.setItem('mastoforum_active_instance', 'https://a.social');

    const creds = switchActiveAccount('https://b.social');

    expect(creds).toEqual({ url: 'https://b.social', token: 'b' });
    expect(activeInstance()).toBe('https://b.social');
    expect(getMastodonCredentials()).toEqual({ url: 'https://b.social', token: 'b' });
    expect(localStorage.getItem('masto_instance')).toBeNull();
    expect(localStorage.getItem('masto_access_token')).toBeNull();
    expect(localStorage.getItem('masto_client_id')).toBeNull();
  });

  it('returns null for an unknown instance', () => {
    expect(switchActiveAccount('https://nope.social')).toBeNull();
  });
});

describe('logoutMastodon', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 200 })));
  });

  it('revokes the active token before clearing it', async () => {
    localStorage.setItem('masto_instance', 'https://a.social');
    localStorage.setItem('masto_access_token', 'tok');
    localStorage.setItem('masto_client_id', 'cid');
    localStorage.setItem('masto_client_secret', 'secret');

    await logoutMastodon();

    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/oauth/revoke');
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({ client_id: 'cid', client_secret: 'secret', token: 'tok' });
  });

  it('promotes the next saved account and drops the logged-out one', async () => {
    localStorage.setItem(
      'mastoforum_accounts',
      JSON.stringify({
        'https://a.social': { url: 'https://a.social', token: 'a', clientId: 'ca' },
        'https://b.social': { url: 'https://b.social', token: 'b', clientId: 'cb' },
      }),
    );
    localStorage.setItem('mastoforum_active_instance', 'https://a.social');

    const next = await logoutMastodon();

    expect(next).toEqual({ url: 'https://b.social', token: 'b' });
    expect(listAccounts().map((acc) => acc.url)).toEqual(['https://b.social']);
    expect(getMastodonCredentials()).toEqual({ url: 'https://b.social', token: 'b' });
    expect(localStorage.getItem('masto_access_token')).toBeNull();
  });

  it('clears all storage and returns null when the last account logs out', async () => {
    localStorage.setItem(
      'mastoforum_accounts',
      JSON.stringify({
        'https://only.social': { url: 'https://only.social', token: 'tok', clientId: 'cid' },
      }),
    );
    localStorage.setItem('mastoforum_active_instance', 'https://only.social');

    const result = await logoutMastodon();

    expect(result).toBeNull();
    expect(activeInstance()).toBeNull();
    expect(localStorage.getItem('mastoforum_accounts')).toBeNull();
  });
});

describe('guest browsing', () => {
  const instanceBody = {
    version: '4.5.1',
    api_versions: { mastodon: 7 },
    configuration: { statuses: { max_characters: 500 } },
  };
  const answer = (status: number) =>
    vi.fn<typeof fetch>(async () => new Response(JSON.stringify(instanceBody), { status }));

  beforeEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('stores the instance origin and its config, and sends no credentials', async () => {
    const fetchMock = answer(200);
    vi.stubGlobal('fetch', fetchMock);

    await expect(beginGuestBrowsing('mstdn.example/some/path')).resolves.toBe('https://mstdn.example');

    expect(getGuestInstance()).toBe('https://mstdn.example');
    expect(JSON.parse(localStorage.getItem('masto_instance_config')!)).toMatchObject({
      version: '4.5.1',
      api_versions: { mastodon: 7 },
      statuses: { max_characters: 500 },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://mstdn.example/api/v2/instance');
    expect(fetchMock.mock.calls[0][1]).toBeUndefined();
    // Guest browsing creates no account and no token.
    expect(listAccounts()).toEqual([]);
    expect(getMastodonCredentials()).toBeNull();
  });

  it('starts no guest when another tab signed in during the fetch', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      localStorage.setItem('mastoforum_active_instance', 'https://home.example');
      localStorage.setItem('masto_instance_config', '{"version":"4.5.0"}');
      return new Response(JSON.stringify(instanceBody), { status: 200 });
    }));
    await expect(beginGuestBrowsing('mstdn.example')).resolves.toBeNull();
    expect(getGuestInstance()).toBeNull();
    expect(localStorage.getItem('masto_instance_config')).toBe('{"version":"4.5.0"}');
  });

  it('stores nothing when the instance does not answer', async () => {
    vi.stubGlobal('fetch', answer(500));
    await expect(beginGuestBrowsing('down.example')).rejects.toThrow(/could not reach/i);
    expect(getGuestInstance()).toBeNull();
    expect(localStorage.getItem('masto_instance_config')).toBeNull();
  });

  it('stores nothing on a network failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(beginGuestBrowsing('down.example')).rejects.toThrow(/could not reach/i);
    expect(getGuestInstance()).toBeNull();
  });

  it('rejects an address that is not an https instance before any request', async () => {
    const fetchMock = answer(200);
    vi.stubGlobal('fetch', fetchMock);
    await expect(beginGuestBrowsing('http://mastodon.social')).rejects.toThrow(/https/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('forgets the instance and its config on leaving', async () => {
    vi.stubGlobal('fetch', answer(200));
    await beginGuestBrowsing('mstdn.example');
    endGuestBrowsing();
    expect(getGuestInstance()).toBeNull();
    expect(localStorage.getItem('masto_instance_config')).toBeNull();
  });

  it('keeps the active account config when a guest leaves', () => {
    localStorage.setItem('mastoforum_active_instance', 'https://home.example');
    localStorage.setItem('masto_instance_config', '{"version":"4.5.0"}');
    localStorage.setItem('mastoforum_guest_instance', 'https://other.example');
    endGuestBrowsing();
    expect(getGuestInstance()).toBeNull();
    expect(localStorage.getItem('masto_instance_config')).toBe('{"version":"4.5.0"}');
  });

  it('ends guest browsing when an account signs in', async () => {
    localStorage.setItem('mastoforum_guest_instance', 'https://example.com');
    sessionStorage.setItem('masto_oauth_state', 's');
    sessionStorage.setItem('masto_code_verifier', 'v');
    sessionStorage.setItem('masto_pending_instance', 'https://example.com');
    sessionStorage.setItem('masto_pending_client_id', 'c');
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input) =>
        String(input).endsWith('/oauth/token')
          ? new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 })
          : new Response(JSON.stringify(instanceBody), { status: 200 }),
      ),
    );
    await handleMastodonCallback('code', 's');
    expect(getGuestInstance()).toBeNull();
    expect(getMastodonCredentials()).toMatchObject({ url: 'https://example.com', token: 'tok' });
  });
});
