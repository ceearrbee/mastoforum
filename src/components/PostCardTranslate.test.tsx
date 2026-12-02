import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { mastodon } from 'masto';
import PostCard from './PostCard';
import { SettingsProvider } from '../context/SettingsContext';

const translate = vi.fn();
const prefsFetch = vi.fn();
const client = {
  v1: {
    statuses: { $select: () => ({ translate }) },
    preferences: { fetch: prefsFetch },
  },
};
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ client, credentials: { url: 'https://home.example', token: 't' } }),
}));

const post = (extra: Partial<mastodon.v1.Status> = {}) =>
  ({
    id: 'p1',
    content: '<p>Guten Tag</p>',
    spoilerText: '',
    visibility: 'public',
    language: 'de',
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

function renderCard(p: mastodon.v1.Status) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (status: mastodon.v1.Status) => (
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <SettingsProvider>
          <PostCard post={status} index={0} onAction={vi.fn()} />
        </SettingsProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
  const utils = render(tree(p));
  return { ...utils, rerenderWith: (status: mastodon.v1.Status) => utils.rerender(tree(status)) };
}

const translateButton = () => screen.queryByRole('button', { name: /^(translate|translating|show original)/i });

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('masto_instance_config', JSON.stringify({ translation: { enabled: true } }));
  translate.mockReset().mockResolvedValue({
    content: '<p>Good day</p>',
    detectedLanguageSource: 'DE',
    provider: 'DeepL.com',
  });
  prefsFetch.mockReset().mockResolvedValue({ 'posting:default:language': 'en' });
});

describe('post language attribute', () => {
  it('sets lang on the body from the post language', () => {
    const { container } = renderCard(post({ language: 'de' }));
    expect(container.querySelector('.post-content')).toHaveAttribute('lang', 'de');
  });

  it('leaves lang off when the server sent none', () => {
    const { container } = renderCard(post({ language: null }));
    expect(container.querySelector('.post-content')).not.toHaveAttribute('lang');
  });

  it('puts lang on the content warning summary too', () => {
    const { container } = renderCard(post({ spoilerText: 'Politik' }));
    expect(container.querySelector('summary')).toHaveAttribute('lang', 'de');
  });
});

describe('translate button', () => {
  it('shows for a post in another language once the server preference loads', async () => {
    renderCard(post());
    expect(await screen.findByRole('button', { name: 'Translate' })).toBeInTheDocument();
  });

  it('is hidden when the server has translation disabled', async () => {
    localStorage.setItem('masto_instance_config', JSON.stringify({ translation: { enabled: false } }));
    renderCard(post());
    await waitFor(() => expect(prefsFetch).toHaveBeenCalled());
    expect(translateButton()).toBeNull();
  });

  it('is hidden when the post is in the reader language', async () => {
    renderCard(post({ language: 'en' }));
    await waitFor(() => expect(prefsFetch).toHaveBeenCalled());
    expect(translateButton()).toBeNull();
  });

  it('is hidden for a followers-only post', async () => {
    renderCard(post({ visibility: 'private' }));
    await waitFor(() => expect(prefsFetch).toHaveBeenCalled());
    expect(translateButton()).toBeNull();
  });
});

describe('translating a post', () => {
  it('requests the reader language, shows the result in place, and restores the original', async () => {
    const { container } = renderCard(post());
    fireEvent.click(await screen.findByRole('button', { name: 'Translate' }));

    await waitFor(() => expect(container.querySelector('.post-content')).toHaveTextContent('Good day'));
    expect(translate).toHaveBeenCalledWith({ lang: 'en' });
    expect(container.querySelector('.post-content')).toHaveAttribute('lang', 'en');
    expect(screen.getByText('Translated from German by DeepL.com')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show original' }));
    expect(container.querySelector('.post-content')).toHaveTextContent('Guten Tag');
    expect(container.querySelector('.post-content')).toHaveAttribute('lang', 'de');

    fireEvent.click(screen.getByRole('button', { name: 'Translate' }));
    expect(container.querySelector('.post-content')).toHaveTextContent('Good day');
    expect(translate).toHaveBeenCalledTimes(1);
  });

  it('sanitizes the translated HTML', async () => {
    translate.mockResolvedValue({
      content: '<p>Hi<img src=x onerror="alert(1)"><script>alert(2)</script></p><a href="javascript:alert(3)">x</a>',
      detectedLanguageSource: 'de',
      provider: 'LibreTranslate',
    });
    const { container } = renderCard(post());
    fireEvent.click(await screen.findByRole('button', { name: 'Translate' }));
    await screen.findByRole('button', { name: 'Show original' });

    const body = container.querySelector('.post-content')!;
    expect(body).toHaveTextContent('Hi');
    expect(body.querySelector('script, img')).toBeNull();
    expect(body.innerHTML).not.toContain('onerror');
    expect(body.innerHTML).not.toContain('javascript:');
  });

  it('reports a failed translation and keeps the original', async () => {
    translate.mockRejectedValue(new Error('Translation service unavailable'));
    const { container } = renderCard(post());
    fireEvent.click(await screen.findByRole('button', { name: 'Translate' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Translation service unavailable');
    expect(container.querySelector('.post-content')).toHaveTextContent('Guten Tag');
    expect(screen.getByRole('button', { name: 'Translate' })).toBeEnabled();
  });

  it('drops a translation when the post is edited, even if the edit lands mid-request', async () => {
    let finish!: (t: unknown) => void;
    translate.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const { container, rerenderWith } = renderCard(post());
    fireEvent.click(await screen.findByRole('button', { name: 'Translate' }));

    rerenderWith(post({ content: '<p>Guten Abend</p>' }));
    finish({ content: '<p>Good day</p>', detectedLanguageSource: 'de', provider: 'DeepL.com' });

    await waitFor(() => expect(screen.getByRole('button', { name: 'Translate' })).toBeEnabled());
    expect(container.querySelector('.post-content')).toHaveTextContent('Guten Abend');
    expect(screen.queryByText(/^Translated/)).toBeNull();
  });
});
