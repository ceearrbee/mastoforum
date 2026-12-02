import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { mastodon } from 'masto';
import PostCard from './PostCard';
import { SettingsProvider } from '../context/SettingsContext';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    client: { v1: {} },
    credentials: { url: 'https://home.example', token: 't' },
  }),
}));

const post = (extra: Record<string, unknown> = {}) =>
  ({
    id: 'p1',
    content: '<p>Alpha beta gamma.</p>',
    spoilerText: '',
    visibility: 'public',
    createdAt: '2026-05-01T00:00:00Z',
    editedAt: null,
    favouritesCount: 0,
    reblogsCount: 0,
    repliesCount: 0,
    mediaAttachments: [],
    emojis: [],
    reblog: null,
    account: { id: 'a1', acct: 'ada', displayName: 'Ada', username: 'ada', avatar: '' },
    ...extra,
  }) as unknown as mastodon.v1.Status;

const approval = (currentUser: string) => ({ quoteApproval: { automatic: [], manual: [], currentUser } });

interface Options {
  version?: string;
  ownAccountId?: string;
  withQuoteHandler?: boolean;
  readOnly?: boolean;
}

function renderCard(p: mastodon.v1.Status, { version = '4.5.0', ownAccountId, withQuoteHandler = true, readOnly }: Options = {}) {
  localStorage.setItem('masto_instance_config', JSON.stringify({ version }));
  const onQuote = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <SettingsProvider>
          <PostCard
            post={p}
            index={0}
            ownAccountId={ownAccountId}
            onAction={vi.fn()}
            onReplyClick={readOnly ? undefined : vi.fn()}
            onQuoteClick={withQuoteHandler ? onQuote : undefined}
            readOnly={readOnly}
          />
        </SettingsProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { onQuote };
}

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('PostCard Quote action', () => {
  it('quotes the post when the author approves automatically', () => {
    const p = post(approval('automatic'));
    const { onQuote } = renderCard(p);
    fireEvent.click(screen.getByRole('button', { name: 'Quote' }));
    expect(onQuote).toHaveBeenCalledWith(p);
  });

  it('explains manual review in the label and tooltip but still lets the reader quote', () => {
    const { onQuote } = renderCard(post(approval('manual')));
    const button = screen.getByRole('button', { name: /quote.*reviews quotes/i });
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute('title', expect.stringMatching(/reviews quotes/i));
    fireEvent.click(button);
    expect(onQuote).toHaveBeenCalledTimes(1);
  });

  it('disables Quote with the reason when the author denies quotes', () => {
    const { onQuote } = renderCard(post(approval('denied')));
    const button = screen.getByRole('button', { name: /quote.*does not allow/i });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onQuote).not.toHaveBeenCalled();
  });

  it('warns that an unknown policy may be declined', () => {
    renderCard(post(approval('unknown')));
    expect(screen.getByRole('button', { name: 'Quote' })).toHaveAttribute(
      'title',
      expect.stringMatching(/may be declined/i),
    );
  });

  it('lets authors quote their own post', () => {
    renderCard(post({ ...approval('denied'), account: { id: 'me', acct: 'me', displayName: 'Me', username: 'me', avatar: '' } }), {
      ownAccountId: 'me',
    });
    expect(screen.getByRole('button', { name: 'Quote' })).toBeEnabled();
  });

  it.each([
    ['a server older than Mastodon 4.5', { version: '4.4.3' }],
    ['a server that imitates Mastodon', { version: '4.5.0 (compatible; GoToSocial 0.20.0)' }],
    ['a page that does not offer quoting', { withQuoteHandler: false }],
    ['a guest', { readOnly: true }],
  ])('hides Quote on %s', (_label, options: Options) => {
    renderCard(post(approval('automatic')), options);
    expect(screen.queryByRole('button', { name: /quote/i })).toBeNull();
  });

  it('hides Quote when the post carries no approval summary', () => {
    renderCard(post());
    expect(screen.queryByRole('button', { name: /quote/i })).toBeNull();
  });

  it('never offers Quote on a private mention', () => {
    renderCard(post({ ...approval('automatic'), visibility: 'direct' }));
    expect(screen.getByRole('button', { name: /quote.*private mentions/i })).toBeDisabled();
  });
});

describe('PostCard read-only (guest)', () => {
  it('swaps reactions for counts and a sign-in prompt', () => {
    renderCard(post({ favouritesCount: 4, reblogsCount: 1 }), { readOnly: true });
    expect(screen.getByText('4 likes · 1 boosts')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in to reply' })).toBeInTheDocument();
    for (const name of [/^like/i, /^boost/i, /^save/i, /^reply$/i]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });
});

describe('PostCard incoming quotes', () => {
  const quoted = post({ id: 'q9', content: '<p>The quoted words.</p>' });

  it('shows an accepted quote with its author', () => {
    renderCard(post({ quote: { state: 'accepted', quotedStatus: quoted } }));
    expect(screen.getByText(/Quoting/)).toBeInTheDocument();
    // The summary previews the quoted text and the opened body repeats it.
    expect(screen.getAllByText(/The quoted words/).length).toBeGreaterThan(0);
  });

  it('shows the content warning, not the text, in a quote summary', () => {
    const cw = post({ id: 'q8', spoilerText: 'Spoilers', content: '<p>The twist is hidden.</p>' });
    renderCard(post({ quote: { state: 'accepted', quotedStatus: cw } }));
    expect(screen.getByText(/CW: Spoilers/)).toBeInTheDocument();
    const summary = document.querySelector('summary');
    expect(summary).not.toHaveTextContent(/twist/);
  });

  it.each([
    ['pending', /awaiting approval/i],
    ['rejected', /declined/i],
    ['revoked', /withdrew/i],
    ['deleted', /was deleted/i],
    ['unauthorized', /not visible to you/i],
    ['blocked_account', /you blocked the quoted account/i],
    ['muted_account', /you muted/i],
  ])('shows a %s quote as a notice without a quoted post', (state, text) => {
    renderCard(post({ quote: { state, quotedStatus: null } }));
    expect(screen.getByRole('note')).toHaveTextContent(text);
    expect(screen.queryByText(/Quoting/)).toBeNull();
  });

  it('links an accepted quote that came back as an id only', () => {
    renderCard(post({ quote: { state: 'accepted', quotedStatusId: '77' } }));
    expect(screen.getByRole('link', { name: 'Open the quoted post' })).toHaveAttribute('href', '/thread/77');
  });

  it('shows nothing for a post that quotes nothing', () => {
    renderCard(post());
    expect(screen.queryByRole('note')).toBeNull();
  });
});
