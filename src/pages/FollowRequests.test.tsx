import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { mastodon } from 'masto';
import FollowRequests from './FollowRequests';

const api = vi.hoisted(() => ({
  list: vi.fn(),
  authorize: vi.fn(),
  reject: vi.fn(),
  signedIn: true,
}));

vi.mock('../context/AuthContext', () => {
  const client = {
    v1: {
      followRequests: {
        list: { $raw: api.list },
        $select: () => ({ authorize: api.authorize, reject: api.reject }),
      },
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
        <FollowRequests />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...view, qc };
}

beforeEach(() => {
  vi.clearAllMocks();
  api.signedIn = true;
  api.list.mockResolvedValue(page([]));
  api.authorize.mockResolvedValue({});
  api.reject.mockResolvedValue({});
});

describe('FollowRequests page', () => {
  it('renders one h1 and a sign-in prompt when signed out, with no requests', () => {
    api.signedIn = false;
    const { container } = renderPage();
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(screen.getByText('Sign in to manage follow requests.')).toBeInTheDocument();
    expect(api.list).not.toHaveBeenCalled();
  });

  it('renders each pending request with its Approve and Deny actions', async () => {
    api.list.mockResolvedValue(page([account('ann'), account('bob')]));
    const { container } = renderPage();

    expect(await screen.findByText('ANN')).toBeInTheDocument();
    expect(screen.getByText('@bob@elsewhere.social')).toBeInTheDocument();
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Approve @ann@elsewhere.social' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Deny @bob@elsewhere.social' })).toBeInTheDocument();
  });

  it('shows an empty message when there are no pending requests', async () => {
    renderPage();
    expect(await screen.findByText('No pending follow requests.')).toBeInTheDocument();
  });

  it.each([
    ['Approve', api.authorize],
    ['Deny', api.reject],
  ])('%s calls the API and refreshes the list', async (action, call) => {
    api.list
      .mockResolvedValueOnce(page([account('ann'), account('bob')]))
      .mockResolvedValue(page([account('bob')]));
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: `${action} @ann@elsewhere.social` }));

    await waitFor(() => expect(call).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('ANN')).toBeNull());
    expect(screen.getByText('BOB')).toBeInTheDocument();
  });
});
