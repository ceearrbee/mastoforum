import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { mastodon } from 'masto';
import Profile from './Profile';

const credentials = { url: 'https://home.example', token: 't' };

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ client: {} as mastodon.rest.Client, credentials }),
}));

function account(overrides: Partial<mastodon.v1.Account> = {}): mastodon.v1.Account {
  return {
    id: 'acc1',
    acct: 'ada@social',
    username: 'ada',
    displayName: 'Ada Lovelace',
    avatar: '',
    note: '',
    emojis: [],
    bot: true,
    locked: true,
    createdAt: '2019-03-08T00:00:00.000Z',
    followersCount: 0,
    followingCount: 0,
    statusesCount: 0,
    fields: [
      {
        name: 'Site',
        value: '<a href="https://example.com">example.com</a>',
        verifiedAt: '2024-01-01T00:00:00Z',
      },
      { name: 'Pronouns', value: 'she/her', verifiedAt: null },
    ],
    ...overrides,
  } as unknown as mastodon.v1.Account;
}

function renderProfile(acc = account(), path = '/@ada@social', self: object = { id: 'me' }) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  qc.setQueryData(['account', 'ada@social'], acc);
  qc.setQueryData(['verifyCredentials', credentials.url], self);
  qc.setQueryData(['relationship', 'acc1'], { following: false });
  qc.setQueryData(['accountStatuses', 'acc1'], { pages: [], pageParams: [] });
  qc.setQueryData(['accountPinned', 'acc1'], []);
  qc.setQueryData(['accountFeaturedTags', 'acc1'], []);
  qc.setQueryData(['accountEndorsements', 'acc1'], []);
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/:acct" element={<Profile />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Profile', () => {
  it('renders bot / locked / joined identity badges', () => {
    renderProfile();
    expect(screen.getByText('Bot')).toBeInTheDocument();
    expect(screen.getByText(/Requires follow approval/i)).toBeInTheDocument();
    expect(screen.getByText(/Joined .*2019/)).toBeInTheDocument();
  });

  it('renders profile metadata fields, marking only verified ones', () => {
    const { container } = renderProfile();
    expect(screen.getByText('Site')).toBeInTheDocument();
    expect(screen.getByText('Pronouns')).toBeInTheDocument();
    // One verified field (Site) → exactly one verification mark; Pronouns has none.
    expect(container.querySelectorAll('[aria-label="Verified"]')).toHaveLength(1);
  });

  it('404s a single-segment path that is not an @handle', () => {
    renderProfile(account(), '/notahandle');
    expect(screen.getByText(/doesn't match any route/i)).toBeInTheDocument();
  });

  describe('own profile', () => {
    const self = {
      id: 'acc1',
      displayName: 'Ada Lovelace',
      avatar: '',
      header: '',
      note: '',
      locked: true,
      bot: true,
      emojis: [],
      source: { note: 'About me', fields: [{ name: 'Site', value: 'https://example.com' }] },
    };
    const dialogOpen = () => document.querySelector('.cds--modal.is-visible') !== null;

    it('shows an Edit profile button instead of the account actions', () => {
      renderProfile(account(), '/@ada@social', self);
      expect(screen.getByRole('button', { name: 'Edit profile' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Account actions' })).toBeNull();
      expect(dialogOpen()).toBe(false);
    });

    it('opens the editor from the button, prefilled with the account source', () => {
      renderProfile(account(), '/@ada@social', self);
      fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
      expect(dialogOpen()).toBe(true);
      expect(screen.getByLabelText('Bio')).toHaveValue('About me');
      expect(screen.getByLabelText('Field 1 label')).toHaveValue('Site');
    });

    it('closes the editor with Cancel', () => {
      renderProfile(account(), '/@ada@social', self);
      fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByLabelText('Bio')).toBeNull();
    });

    it('opens the editor straight from ?edit=1', () => {
      renderProfile(account(), '/@ada@social?edit=1', self);
      expect(screen.getByLabelText('Display name')).toHaveValue('Ada Lovelace');
    });

    it('ignores ?edit=1 on someone else\'s profile', () => {
      renderProfile(account(), '/@ada@social?edit=1');
      expect(screen.queryByLabelText('Display name')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Edit profile' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Account actions' })).toBeInTheDocument();
    });
  });
});

describe('Profile header', () => {
  const self = {
    id: 'acc1',
    displayName: 'Ada Lovelace',
    avatar: '',
    header: '',
    note: '',
    locked: true,
    bot: true,
    emojis: [],
    source: { note: 'About me', fields: [] },
  };

  it('keeps exactly one h1 naming the account, with its actions', () => {
    const { container } = renderProfile(account(), '/@ada@social', self);
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Ada Lovelace' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit profile' })).toBeInTheDocument();
  });

  it('keeps the avatar mounted when the page re-renders', () => {
    const { container } = renderProfile(
      account({ avatar: 'https://home.example/ada.png' }),
      '/@ada@social',
      self,
    );
    const icon = container.querySelector('.cds--page-header__content__icon') as HTMLElement;
    fireEvent.error(icon.querySelector('img') as HTMLImageElement);
    expect(icon.querySelector('img')).toBeNull();

    // Opening the editor changes the search params and re-renders Profile.
    fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
    expect(icon.querySelector('img')).toBeNull();
  });
});
