import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import PinBoardButton from './PinBoardButton';

const api = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), remove: vi.fn() }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    client: {
      v1: {
        featuredTags: {
          list: api.list,
          create: api.create,
          $select: () => ({ remove: api.remove }),
        },
      },
    } as unknown as mastodon.rest.Client,
    credentials: { url: 'https://home.example', token: 't' },
  }),
}));
const toast = vi.hoisted(() => vi.fn());
vi.mock('../utils/toast', () => ({ pushToast: toast }));

const featured = (id: string, name: string) => ({ id, name }) as mastodon.v1.FeaturedTag;

function renderButton(tag = 'dnd') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <PinBoardButton tag={tag} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  toast.mockClear();
  api.list.mockReset().mockResolvedValue([]);
  api.create.mockReset().mockResolvedValue(featured('f1', 'dnd'));
  api.remove.mockReset().mockResolvedValue(undefined);
});

describe('PinBoardButton', () => {
  it('pins an unpinned board, then offers Unpin once the list refreshes', async () => {
    renderButton();
    const pin = await screen.findByRole('button', { name: 'Pin board' });
    expect(pin).toHaveAttribute('aria-pressed', 'false');
    expect(pin).toHaveAttribute('title', expect.stringMatching(/public profile/i));

    api.list.mockResolvedValue([featured('f1', 'dnd')]);
    fireEvent.click(pin);

    await waitFor(() => expect(api.create).toHaveBeenCalledWith({ name: 'dnd' }));
    expect(await screen.findByRole('button', { name: 'Unpin board' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('unpins a pinned board', async () => {
    api.list.mockResolvedValue([featured('f1', 'dnd')]);
    renderButton();
    const unpin = await screen.findByRole('button', { name: 'Unpin board' });
    api.list.mockResolvedValue([]);
    fireEvent.click(unpin);

    await waitFor(() => expect(api.remove).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('button', { name: 'Pin board' })).toBeInTheDocument();
  });

  it('renders nothing when the server has no featured tags endpoint', async () => {
    api.list.mockRejectedValue(new Error('404'));
    const { container } = renderButton();
    await waitFor(() => expect(api.list).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('toasts the server error when pinning fails', async () => {
    api.create.mockRejectedValue(new Error('You have already featured 10 tags'));
    renderButton();
    fireEvent.click(await screen.findByRole('button', { name: 'Pin board' }));

    await waitFor(() => expect(toast).toHaveBeenCalledTimes(1));
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'error',
        subtitle: 'You have already featured 10 tags',
      }),
    );
  });
});

describe('PinBoardButton limit', () => {
  const ten = Array.from({ length: 10 }, (_, i) => featured(`f${i}`, `tag${i}`));

  it('disables Pin at 10 pinned boards and says why', async () => {
    api.list.mockResolvedValue(ten);
    renderButton('dnd');
    const pin = await screen.findByRole('button', { name: 'Pin board' });
    expect(pin).toBeDisabled();
    expect(pin).toHaveAttribute('title', expect.stringMatching(/server allows 10/i));
    fireEvent.click(pin);
    expect(api.create).not.toHaveBeenCalled();
  });

  it('keeps Unpin enabled at 10 pinned boards', async () => {
    api.list.mockResolvedValue(ten);
    renderButton('tag4');
    expect(await screen.findByRole('button', { name: 'Unpin board' })).toBeEnabled();
  });
});
