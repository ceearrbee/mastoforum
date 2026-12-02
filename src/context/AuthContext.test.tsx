import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './AuthContext';
import { notifyUnauthorized } from '../utils/apiErrors';

function Probe() {
  const { credentials, switchAccount } = useAuth();
  return (
    <div>
      <span data-testid="active">{credentials?.url ?? 'none'}</span>
      <button type="button" onClick={() => switchAccount('https://b.social')}>
        switch-b
      </button>
    </div>
  );
}

function renderProvider() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

describe('AuthProvider 401 handling', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(
      'mastoforum_accounts',
      JSON.stringify({
        'https://a.social': { url: 'https://a.social', token: 'tok-a', clientId: 'ca' },
        'https://b.social': { url: 'https://b.social', token: 'tok-b', clientId: 'cb' },
      }),
    );
    localStorage.setItem('mastoforum_active_instance', 'https://a.social');
    fetchMock = vi.fn(async () => new Response('', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
  });

  it('logs out the active account when its own token gets a 401', async () => {
    renderProvider();
    expect(screen.getByTestId('active')).toHaveTextContent('https://a.social');
    act(() => notifyUnauthorized('tok-a'));
    await flush();
    expect(screen.getByTestId('active')).toHaveTextContent('https://b.social');
  });

  it('ignores a 401 for a token that is not the active one', async () => {
    renderProvider();
    act(() => notifyUnauthorized('tok-b'));
    await flush();
    expect(screen.getByTestId('active')).toHaveTextContent('https://a.social');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ignores a late 401 from the previous account after a switch', async () => {
    renderProvider();
    act(() => screen.getByText('switch-b').click());
    expect(screen.getByTestId('active')).toHaveTextContent('https://b.social');
    act(() => notifyUnauthorized('tok-a'));
    await flush();
    expect(screen.getByTestId('active')).toHaveTextContent('https://b.social');
  });

  it('runs one logout for concurrent 401s on the same token', async () => {
    // Two accounts: a double logout would also drop b and leave nobody signed in.
    renderProvider();
    act(() => {
      notifyUnauthorized('tok-a');
      notifyUnauthorized('tok-a');
      notifyUnauthorized('tok-a');
    });
    await flush();
    expect(screen.getByTestId('active')).toHaveTextContent('https://b.social');
    const revokes = fetchMock.mock.calls.filter(([url]) => String(url).includes('/oauth/revoke'));
    expect(revokes).toHaveLength(1);
  });

  it('follows an active-account change made in another tab', async () => {
    renderProvider();
    localStorage.setItem('mastoforum_active_instance', 'https://b.social');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'mastoforum_active_instance' }));
    });
    await flush();
    expect(screen.getByTestId('active')).toHaveTextContent('https://b.social');
  });

  it('never renders the new account with the old account cache', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['marker', 'notifications'], 'a-newest');
    const seen: string[] = [];
    function CacheProbe() {
      const { credentials } = useAuth();
      seen.push(`${credentials?.url}:${String(queryClient.getQueryData(['marker', 'notifications']))}`);
      return null;
    }
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <CacheProbe />
        </AuthProvider>
      </QueryClientProvider>,
    );
    localStorage.setItem('mastoforum_active_instance', 'https://b.social');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'mastoforum_active_instance' }));
    });
    await flush();
    expect(seen).toContain('https://a.social:a-newest');
    expect(seen).toContain('https://b.social:undefined');
    expect(seen).not.toContain('https://b.social:a-newest');
  });
});

describe('AuthProvider guest browsing', () => {
  const requests: { url: string; auth: string | null }[] = [];

  function GuestProbe() {
    const { credentials, client, readClient, guestInstance, isGuest, startGuest, stopGuest } = useAuth();
    return (
      <div>
        <span data-testid="creds">{credentials ? 'yes' : 'no'}</span>
        <span data-testid="client">{client ? 'yes' : 'no'}</span>
        <span data-testid="read">{readClient ? 'yes' : 'no'}</span>
        <span data-testid="guest">{String(isGuest)}:{guestInstance ?? 'none'}</span>
        <button type="button" onClick={() => void startGuest('guest.example')}>start</button>
        <button type="button" onClick={() => stopGuest()}>stop</button>
        <button type="button" onClick={async () => {
          await readClient?.v1.timelines.tag.$select('dnd').list();
        }}>
          read
        </button>
      </div>
    );
  }

  const renderGuest = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <GuestProbe />
        </AuthProvider>
      </QueryClientProvider>,
    );

  beforeEach(() => {
    localStorage.clear();
    requests.length = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: Request | string) => {
        const req = typeof input === 'string' ? new Request(input) : input;
        requests.push({ url: req.url, auth: req.headers.get('authorization') });
        const body = req.url.endsWith('/api/v2/instance') ? { version: '4.5.0', configuration: {} } : [];
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
  });

  it('starts with no guest, no client and no read client', () => {
    renderGuest();
    expect(screen.getByTestId('guest')).toHaveTextContent('false:none');
    expect(screen.getByTestId('client')).toHaveTextContent('no');
    expect(screen.getByTestId('read')).toHaveTextContent('no');
  });

  it('gives a guest a read client but no authenticated client or credentials', async () => {
    renderGuest();
    act(() => screen.getByText('start').click());
    await flush();
    expect(screen.getByTestId('guest')).toHaveTextContent('true:https://guest.example');
    expect(screen.getByTestId('creds')).toHaveTextContent('no');
    expect(screen.getByTestId('client')).toHaveTextContent('no');
    expect(screen.getByTestId('read')).toHaveTextContent('yes');
  });

  it('reads public data without an Authorization header', async () => {
    renderGuest();
    act(() => screen.getByText('start').click());
    await flush();
    act(() => screen.getByText('read').click());
    await flush();
    const read = requests.find((r) => r.url.includes('/timelines/tag/dnd'));
    expect(read).toBeDefined();
    expect(requests.every((r) => r.auth === null)).toBe(true);
  });

  it('restores the guest instance after a reload', () => {
    localStorage.setItem('mastoforum_guest_instance', 'https://guest.example');
    renderGuest();
    expect(screen.getByTestId('guest')).toHaveTextContent('true:https://guest.example');
  });

  it('stops being a guest on request', async () => {
    renderGuest();
    act(() => screen.getByText('start').click());
    await flush();
    act(() => screen.getByText('stop').click());
    expect(screen.getByTestId('guest')).toHaveTextContent('false:none');
    expect(screen.getByTestId('read')).toHaveTextContent('no');
  });

  it('ignores a stored guest instance once an account is active', () => {
    localStorage.setItem('mastoforum_guest_instance', 'https://guest.example');
    localStorage.setItem(
      'mastoforum_accounts',
      JSON.stringify({ 'https://a.social': { url: 'https://a.social', token: 'tok-a', clientId: 'ca' } }),
    );
    localStorage.setItem('mastoforum_active_instance', 'https://a.social');
    renderGuest();
    expect(screen.getByTestId('guest')).toHaveTextContent('false:none');
    expect(screen.getByTestId('client')).toHaveTextContent('yes');
  });

  it('drops cached guest reads when another tab signs in to the same instance', async () => {
    const qc = new QueryClient();
    localStorage.setItem('mastoforum_guest_instance', 'https://guest.example');
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <GuestProbe />
        </AuthProvider>
      </QueryClientProvider>,
    );
    qc.setQueryData(['thread', '1'], { guest: true });
    localStorage.setItem(
      'mastoforum_accounts',
      JSON.stringify({ 'https://guest.example': { url: 'https://guest.example', token: 't', clientId: 'c' } }),
    );
    localStorage.setItem('mastoforum_active_instance', 'https://guest.example');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'mastoforum_active_instance' }));
    });
    await flush();
    expect(screen.getByTestId('client')).toHaveTextContent('yes');
    expect(qc.getQueryData(['thread', '1'])).toBeUndefined();
  });

  it('follows a guest change made in another tab', async () => {
    renderGuest();
    localStorage.setItem('mastoforum_guest_instance', 'https://other.example');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'mastoforum_guest_instance' }));
    });
    await flush();
    expect(screen.getByTestId('guest')).toHaveTextContent('true:https://other.example');
  });
});
