import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { mastodon } from 'masto';
import Blocks from './Blocks';

const api = vi.hoisted(() => ({
  list: vi.fn(),
  domainList: vi.fn(),
  unblock: vi.fn(),
  removeDomain: vi.fn(),
  signedIn: true,
}));

vi.mock('../context/AuthContext', () => {
  const client = {
    v1: {
      blocks: { list: { $raw: api.list } },
      domainBlocks: { list: { $raw: api.domainList }, remove: api.removeDomain },
      accounts: { $select: () => ({ unblock: api.unblock }) },
    },
  };
  return {
    useAuth: () =>
      api.signedIn
        ? { client, credentials: { url: 'https://home.example', token: 't' } }
        : { client: undefined, credentials: null },
  };
});

const account = (id: string) =>
  ({
    id,
    acct: `${id}@elsewhere.social`,
    username: id,
    displayName: id.toUpperCase(),
    avatar: '',
    emojis: [],
  }) as unknown as mastodon.v1.Account;

const page = <T,>(data: T[], link?: string) => ({
  data,
  headers: new Headers(link ? { link } : {}),
});

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Blocks />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...view, qc };
}

const openDomainsTab = () => fireEvent.click(screen.getByRole('tab', { name: 'Domains' }));

beforeEach(() => {
  vi.clearAllMocks();
  // Carbon's Tabs read matchMedia, which jsdom lacks.
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  api.signedIn = true;
  api.list.mockResolvedValue(page([]));
  api.domainList.mockResolvedValue(page([]));
  api.unblock.mockResolvedValue({});
  api.removeDomain.mockResolvedValue(undefined);
});

describe('Blocks page', () => {
  it('renders one h1 and a sign-in prompt when signed out, with no requests', () => {
    api.signedIn = false;
    const { container } = renderPage();
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(screen.getByText('Sign in to manage blocks.')).toBeInTheDocument();
    expect(api.list).not.toHaveBeenCalled();
    expect(api.domainList).not.toHaveBeenCalled();
  });

  it('lists blocked accounts with an unblock button each', async () => {
    api.list.mockResolvedValue(page([account('ann'), account('bob')]));
    const { container } = renderPage();

    expect(await screen.findByText('ANN')).toBeInTheDocument();
    expect(screen.getByText('@bob@elsewhere.social')).toBeInTheDocument();
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /^Unblock @/ })).toHaveLength(2);
  });

  it('shows an empty message when no account is blocked', async () => {
    renderPage();
    expect(await screen.findByText('You have not blocked anyone.')).toBeInTheDocument();
  });

  it('unblocks an account and refreshes the list', async () => {
    api.list
      .mockResolvedValueOnce(page([account('ann'), account('bob')]))
      .mockResolvedValue(page([account('bob')]));
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Unblock @ann@elsewhere.social' }));

    await waitFor(() => expect(api.unblock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText('ANN')).toBeNull());
    expect(screen.getByText('BOB')).toBeInTheDocument();
  });

  it('pages accounts with the max_id from the Link header', async () => {
    api.list
      .mockResolvedValueOnce(
        page([account('ann')], '<https://home.example/api/v1/blocks?limit=40&max_id=777>; rel="next"'),
      )
      .mockResolvedValueOnce(page([account('bob')]));
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));

    expect(await screen.findByText('BOB')).toBeInTheDocument();
    expect(api.list).toHaveBeenNthCalledWith(1, { limit: 40 });
    expect(api.list).toHaveBeenNthCalledWith(2, { limit: 40, maxId: '777' });
  });

  it('fetches blocked domains only once the Domains tab is opened', async () => {
    api.domainList.mockResolvedValue(page(['spam.example', 'noise.example']));
    renderPage();
    await screen.findByText('You have not blocked anyone.');
    expect(api.domainList).not.toHaveBeenCalled();

    openDomainsTab();

    expect(await screen.findByText('spam.example')).toBeInTheDocument();
    expect(screen.getByText('noise.example')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Unblock \S+\.example$/ })).toHaveLength(2);
  });

  it('shows an empty message when no domain is blocked', async () => {
    renderPage();
    openDomainsTab();
    expect(await screen.findByText('You have not blocked any domains.')).toBeInTheDocument();
  });

  it('unblocks a domain and refreshes the list', async () => {
    api.domainList
      .mockResolvedValueOnce(page(['spam.example', 'noise.example']))
      .mockResolvedValue(page(['noise.example']));
    renderPage();
    openDomainsTab();

    fireEvent.click(await screen.findByRole('button', { name: 'Unblock spam.example' }));

    await waitFor(() => expect(api.removeDomain).toHaveBeenCalledWith({ domain: 'spam.example' }));
    await waitFor(() => expect(screen.queryByText('spam.example')).toBeNull());
    expect(screen.getByText('noise.example')).toBeInTheDocument();
  });

  it('refreshes cached relationships after unblocking a domain', async () => {
    api.domainList.mockResolvedValue(page(['spam.example']));
    const { qc } = renderPage();
    qc.setQueryData(['relationship', 'acc1'], { domainBlocking: true });
    openDomainsTab();

    fireEvent.click(await screen.findByRole('button', { name: 'Unblock spam.example' }));

    await waitFor(() => expect(qc.getQueryState(['relationship', 'acc1'])?.isInvalidated).toBe(true));
  });

  it('pages domains with the max_id from the Link header', async () => {
    api.domainList
      .mockResolvedValueOnce(
        page(['a.example'], '<https://home.example/api/v1/domain_blocks?limit=40&max_id=31>; rel="next"'),
      )
      .mockResolvedValueOnce(page(['b.example']));
    renderPage();
    openDomainsTab();

    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));

    expect(await screen.findByText('b.example')).toBeInTheDocument();
    expect(api.domainList).toHaveBeenNthCalledWith(2, { limit: 40, maxId: '31' });
  });
});
