import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { mastodon } from 'masto';
import PostCard from './PostCard';
import { SettingsProvider } from '../context/SettingsContext';

const credentials = { url: 'https://home.example', token: 't' };

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ client: { v1: {} }, credentials }),
}));

const post = (extra: Partial<mastodon.v1.Status> = {}) =>
  ({
    id: 'p1',
    content: '<p>Alpha beta gamma.</p>',
    spoilerText: '',
    createdAt: new Date('2026-05-01T00:00:00Z').toISOString(),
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

function renderCard(p: mastodon.v1.Status, prefs?: Partial<mastodon.v1.Preference>) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (prefs) qc.setQueryData(['preferences', credentials.url], prefs);
  const onReply = vi.fn();
  const view = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <SettingsProvider>
          <PostCard post={p} index={0} onAction={vi.fn()} onReplyClick={onReply} />
        </SettingsProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...view, onReply };
}

function select(node: Node, start: number, end: number) {
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  const sel = window.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
}

const replyButton = () => screen.getByRole('button', { name: 'Reply' });

beforeEach(() => {
  localStorage.clear();
  window.getSelection()?.removeAllRanges();
});

describe('PostCard reply with a selection', () => {
  it('passes the text selected in the body', () => {
    const { container, onReply } = renderCard(post());
    const text = container.querySelector('.post-content p')!.firstChild!;
    select(text, 6, 10);
    fireEvent.pointerDown(replyButton());
    window.getSelection()!.removeAllRanges();
    fireEvent.click(replyButton());
    expect(onReply).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }), 'beta');
  });

  it('clips a selection that ends past the body, as a Chromium triple-click does', () => {
    const { container, onReply } = renderCard(post());
    const range = document.createRange();
    range.setStart(container.querySelector('.post-content p')!.firstChild!, 0);
    range.setEndAfter(replyButton());
    window.getSelection()!.addRange(range);
    fireEvent.click(replyButton());
    expect(onReply).toHaveBeenCalledWith(expect.anything(), 'Alpha beta gamma.');
  });

  it('drops the pointerdown snapshot when the pointer leaves the button', () => {
    const { container, onReply } = renderCard(post());
    select(container.querySelector('.post-content p')!.firstChild!, 0, 5);
    fireEvent.pointerDown(replyButton());
    fireEvent.pointerLeave(replyButton());
    window.getSelection()!.removeAllRanges();
    fireEvent.click(replyButton());
    expect(onReply).toHaveBeenCalledWith(expect.anything(), undefined);
  });

  it('passes no quote when the selection is outside the body', () => {
    const { onReply } = renderCard(post());
    const name = screen.getAllByText('Ada')[0].firstChild ?? screen.getAllByText('Ada')[0];
    select(name, 0, 2);
    fireEvent.click(replyButton());
    expect(onReply).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }), undefined);
  });
});

describe('PostCard content warnings', () => {
  const cw = post({ spoilerText: 'Spoilers' });

  it('starts closed by default', () => {
    const { container } = renderCard(cw);
    expect(container.querySelector('details')).not.toHaveAttribute('open');
  });

  it('starts open when the server says to expand them', () => {
    const { container } = renderCard(cw, { 'reading:expand:spoilers': true });
    expect(container.querySelector('details')).toHaveAttribute('open');
  });
});
