import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import ComposerEditor from './ComposerEditor';
import { SettingsProvider } from '../context/SettingsContext';

// The real editor lazy-loads EasyMDE/CodeMirror; the toolbar is what is under test.
vi.mock('react-simplemde-editor', () => ({
  default: () => <textarea aria-label="editor" />,
}));
vi.mock('easymde/dist/easymde.min.css', () => ({}));

const list = vi.hoisted(() => vi.fn());
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    client: { v1: { customEmojis: { list } } },
    credentials: { url: 'https://h.example', token: 't' },
  }),
}));

const emoji = (shortcode: string, visibleInPicker = true) =>
  ({
    shortcode,
    url: `https://e.example/${shortcode}.png`,
    staticUrl: `https://e.example/${shortcode}.png`,
    visibleInPicker,
  }) as mastodon.v1.CustomEmoji;

function mount() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SettingsProvider>
        <ComposerEditor value="" onChange={() => {}} />
      </SettingsProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  list.mockReset();
});

describe('ComposerEditor emoji button', () => {
  it('appears once the instance reports custom emoji', async () => {
    list.mockResolvedValue([emoji('blobcat')]);
    mount();
    expect(await screen.findByRole('button', { name: 'Emoji' })).toBeInTheDocument();
  });

  it('stays hidden when every emoji is unlisted from the picker', async () => {
    list.mockResolvedValue([emoji('secret', false)]);
    mount();
    await waitFor(() => expect(list).toHaveBeenCalled());
    await screen.findByLabelText('editor');
    expect(screen.queryByRole('button', { name: 'Emoji' })).toBeNull();
  });

  it('stays hidden on an instance with no custom emoji', async () => {
    list.mockResolvedValue([]);
    mount();
    await waitFor(() => expect(list).toHaveBeenCalled());
    await screen.findByLabelText('editor');
    expect(screen.queryByRole('button', { name: 'Emoji' })).toBeNull();
  });
});
