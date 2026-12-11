import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import ReplyEditor from './ReplyEditor';
import { SettingsProvider } from '../context/SettingsContext';

vi.mock('./ComposerEditor', () => ({
  default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <textarea aria-label="editor" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

const api = vi.hoisted(() => ({
  mediaCreate: vi.fn(),
  mediaUpdate: vi.fn(),
  statusCreate: vi.fn(),
  prefsFetch: vi.fn(),
}));
vi.mock('../context/AuthContext', () => {
  const client = {
    v1: {
      media: { $select: () => ({ update: api.mediaUpdate }) },
      statuses: { create: api.statusCreate },
      preferences: { fetch: api.prefsFetch },
    },
    v2: { media: { create: api.mediaCreate } },
  };
  return { useAuth: () => ({ client, credentials: { url: 'https://h.example', token: 't' } }) };
});

type Props = Parameters<typeof ReplyEditor>[0];

function replyEditor(props: Partial<Extract<Props, { threadId: string }>>) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <SettingsProvider>
        <ReplyEditor threadId="T" {...props} />
      </SettingsProvider>
    </QueryClientProvider>
  );
}

function target(visibility: mastodon.v1.StatusVisibility): mastodon.v1.Status {
  return {
    id: 'R',
    content: '<p>hi</p>',
    visibility,
    account: { id: 'a', acct: 'ada', username: 'ada', displayName: 'Ada' },
  } as unknown as mastodon.v1.Status;
}

const visibilitySelect = () => screen.getByLabelText('Visibility') as HTMLSelectElement;

let blobCount = 0;
const createObjectURL = vi.fn(() => `blob:preview-${++blobCount}`);
const revokeObjectURL = vi.fn();

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('masto_settings', JSON.stringify({ defaultVisibility: 'public' }));
  vi.clearAllMocks();
  blobCount = 0;
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  api.mediaCreate.mockResolvedValue({ id: 'M1' });
  api.mediaUpdate.mockResolvedValue({});
  api.statusCreate.mockResolvedValue({ id: 'S1' });
  api.prefsFetch.mockRejectedValue(new Error('not supported'));
});

describe('ReplyEditor reply visibility', () => {
  it('starts as public when the thread root is public', () => {
    render(replyEditor({ rootVisibility: 'public' }));
    expect(visibilitySelect().value).toBe('public');
  });

  it('is clamped up to the thread root visibility instead of the public default', () => {
    render(replyEditor({ rootVisibility: 'private' }));
    expect(visibilitySelect().value).toBe('private');
  });

  it('is clamped up when the root loads after the editor mounted', () => {
    const { rerender } = render(replyEditor({}));
    expect(visibilitySelect().value).toBe('public');
    rerender(replyEditor({ rootVisibility: 'direct' }));
    expect(visibilitySelect().value).toBe('direct');
  });

  it('is clamped up to the visibility of the post being replied to', () => {
    const { rerender } = render(replyEditor({ rootVisibility: 'public' }));
    rerender(replyEditor({ rootVisibility: 'public', replyTo: target('private') }));
    expect(visibilitySelect().value).toBe('private');
  });
});

describe('ReplyEditor server preferences', () => {
  const prefs = (visibility: string, sensitive = false) =>
    api.prefsFetch.mockResolvedValue({
      'posting:default:visibility': visibility,
      'posting:default:sensitive': sensitive,
    });

  it("follows the server's default visibility once it loads", async () => {
    localStorage.setItem('masto_settings', JSON.stringify({ defaultVisibility: 'server' }));
    prefs('private');
    render(replyEditor({ rootVisibility: 'public' }));
    expect(visibilitySelect().value).toBe('unlisted');
    await waitFor(() => expect(visibilitySelect().value).toBe('private'));
  });

  it('does not widen the audience once the author has typed', async () => {
    localStorage.setItem('masto_settings', JSON.stringify({ defaultVisibility: 'server' }));
    let resolve!: (v: unknown) => void;
    api.prefsFetch.mockReturnValue(new Promise((r) => (resolve = r)));
    render(replyEditor({ rootVisibility: 'public' }));
    fireEvent.change(screen.getByLabelText('editor'), { target: { value: 'typed' } });
    await act(async () => {
      resolve({ 'posting:default:visibility': 'public', 'posting:default:sensitive': false });
    });
    expect(visibilitySelect().value).toBe('unlisted');
  });

  it('keeps a visibility the author picked before the preference loaded', async () => {
    localStorage.setItem('masto_settings', JSON.stringify({ defaultVisibility: 'server' }));
    let resolve!: (v: unknown) => void;
    api.prefsFetch.mockReturnValue(new Promise((r) => (resolve = r)));
    render(replyEditor({ rootVisibility: 'public' }));
    fireEvent.change(visibilitySelect(), { target: { value: 'public' } });
    resolve({ 'posting:default:visibility': 'private', 'posting:default:sensitive': false });
    await waitFor(() => expect(api.prefsFetch).toHaveBeenCalled());
    await act(() => new Promise((r) => setTimeout(r, 0)));
    expect(visibilitySelect().value).toBe('public');
  });

  it('ignores the server visibility when a local default is set', async () => {
    prefs('direct');
    render(replyEditor({ rootVisibility: 'public' }));
    await waitFor(() => expect(api.prefsFetch).toHaveBeenCalled());
    await act(() => new Promise((r) => setTimeout(r, 0)));
    expect(visibilitySelect().value).toBe('public');
  });

  it('marks media sensitive by default when the server says so', async () => {
    prefs('public', true);
    const { container } = render(replyEditor({}));
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'p.png', { type: 'image/png' })] } });
    const toggle = await screen.findByRole('switch', { name: /sensitive/i });
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'));
  });
});

describe('ReplyEditor quoting', () => {
  const editor = () => screen.getByLabelText('editor') as HTMLTextAreaElement;

  it('quotes the selected text in place of the whole post', () => {
    render(replyEditor({ replyTo: { ...target('public'), content: '<p>one two three</p>' }, quote: 'two' }));
    expect(editor().value).toBe('@ada\n> two\n\n');
  });

  it('adds a second quote from the same post', () => {
    const post = { ...target('public'), content: '<p>one two three</p>' };
    const { rerender } = render(replyEditor({ replyTo: post, quote: 'one' }));
    rerender(replyEditor({ replyTo: post, quote: 'three' }));
    expect(editor().value).toBe('@ada\n> three\n\n@ada\n> one\n\n');
  });

  it('keeps the quote when the same post is replied to again without a selection', () => {
    const post = { ...target('public'), content: '<p>one two three</p>' };
    const { rerender } = render(replyEditor({ replyTo: post, quote: 'two' }));
    rerender(replyEditor({ replyTo: post }));
    expect(editor().value).toBe('@ada\n> two\n\n');
  });

  it('quotes the whole post without a selection', () => {
    render(replyEditor({ replyTo: target('public') }));
    expect(editor().value).toBe('@ada\n> hi\n\n');
  });
});

describe('ReplyEditor attachments', () => {
  async function attachPhoto(container: HTMLElement, alt: string) {
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['x'], 'photo.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });
    fireEvent.change(await screen.findByLabelText('Alt text'), { target: { value: alt } });
  }

  it('does not post, and names the file, when saving its alt text fails', async () => {
    api.mediaUpdate.mockRejectedValue(new Error('boom'));
    const { container } = render(replyEditor({}));
    await attachPhoto(container, 'A cat');
    fireEvent.change(screen.getByLabelText('editor'), { target: { value: 'hello' } });

    fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));

    expect(await screen.findByText(/alt text for photo\.png/i)).toBeInTheDocument();
    expect(api.statusCreate).not.toHaveBeenCalled();
  });

  it('posts once the alt text saves', async () => {
    const { container } = render(replyEditor({}));
    await attachPhoto(container, 'A cat');

    fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));

    await waitFor(() => expect(api.statusCreate).toHaveBeenCalled());
    expect(api.mediaUpdate).toHaveBeenCalledWith({ description: 'A cat' });
    expect(api.statusCreate.mock.calls[0][0]).toMatchObject({ mediaIds: ['M1'] });
  });

  it('revokes the preview URL when the attachment is removed', async () => {
    const { container } = render(replyEditor({}));
    await attachPhoto(container, '');
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:preview-1');
  });

  it('revokes remaining preview URLs when the editor unmounts', async () => {
    const { container, unmount } = render(replyEditor({}));
    await attachPhoto(container, '');
    expect(revokeObjectURL).not.toHaveBeenCalled();
    unmount();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:preview-1');
  });
});

describe('ReplyEditor post params', () => {
  it('does not send the unsupported allowedMentions field', async () => {
    render(replyEditor({ replyTo: target('public') }));
    fireEvent.change(screen.getByLabelText('editor'), { target: { value: 'hi there' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));

    await waitFor(() => expect(api.statusCreate).toHaveBeenCalled());
    const params = api.statusCreate.mock.calls[0][0] as Record<string, unknown>;
    expect(params).toMatchObject({ inReplyToId: 'R' });
    expect(params).not.toHaveProperty('allowedMentions');
  });
});

describe('ReplyEditor language', () => {
  afterEach(() => vi.restoreAllMocks());
  const languageInput = () => screen.getByRole('combobox', { name: 'Language' });

  /** Picks a language through the ComboBox's typeahead. */
  const pickLanguage = async (name: string) => {
    fireEvent.change(languageInput(), { target: { value: name } });
    fireEvent.click(await screen.findByRole('option', { name }));
  };
  const post = async () => {
    fireEvent.change(screen.getByLabelText('editor'), { target: { value: 'hola' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));
    await waitFor(() => expect(api.statusCreate).toHaveBeenCalled());
    return api.statusCreate.mock.calls[0][0] as Record<string, unknown>;
  };

  it("starts from the server's posting language and sends it", async () => {
    api.prefsFetch.mockResolvedValue({ 'posting:default:language': 'fr' });
    render(replyEditor({}));
    await waitFor(() => expect(languageInput()).toHaveValue('French'));
    expect(await post()).toMatchObject({ language: 'fr' });
  });

  it('falls back to the browser language when the server has no preference', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['de-AT', 'en']);
    api.prefsFetch.mockResolvedValue({ 'posting:default:language': null });
    render(replyEditor({}));
    await waitFor(() => expect(languageInput()).toHaveValue('German'));
    expect(await post()).toMatchObject({ language: 'de' });
  });

  it('sends the language the author picks, even when the preference loads afterwards', async () => {
    api.prefsFetch.mockResolvedValue({ 'posting:default:language': 'fr' });
    render(replyEditor({}));
    // The preference lands first; the author's later pick must win over it.
    await waitFor(() => expect(languageInput()).toHaveValue('French'));
    await pickLanguage('Spanish');
    await waitFor(() => expect(languageInput()).toHaveValue('Spanish'));
    expect(await post()).toMatchObject({ language: 'es' });
  });

  it('leaves language out on Auto-detect', async () => {
    render(replyEditor({}));
    await pickLanguage('Auto-detect');
    expect(await post()).not.toHaveProperty('language');
  });
});

describe('ReplyEditor as a new-topic form', () => {
  beforeEach(() => {
    localStorage.clear();
    api.statusCreate.mockReset();
  });

  const topicEditor = (onPosted = vi.fn()) => (
    <QueryClientProvider client={new QueryClient()}>
      <SettingsProvider>
        <ReplyEditor kind="new-topic" tag="dnd" onPosted={onPosted} onCancel={vi.fn()} />
      </SettingsProvider>
    </QueryClientProvider>
  );

  it('reports attachments to the host and clears the report when they go', async () => {
    const onMediaChange = vi.fn();
    const { container, unmount } = render(
      <QueryClientProvider client={new QueryClient()}>
        <SettingsProvider>
          <ReplyEditor
            kind="new-topic"
            tag="dnd"
            onPosted={vi.fn()}
            onCancel={vi.fn()}
            onMediaChange={onMediaChange}
          />
        </SettingsProvider>
      </QueryClientProvider>,
    );
    expect(onMediaChange).toHaveBeenLastCalledWith(false);

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['x'], 'photo.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });
    await screen.findByLabelText('Alt text');
    expect(onMediaChange).toHaveBeenLastCalledWith(true);

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(onMediaChange).toHaveBeenLastCalledWith(false);

    fireEvent.change(input, { target: { files: [file] } });
    await screen.findByLabelText('Alt text');
    unmount();
    expect(onMediaChange).toHaveBeenLastCalledWith(false);
  });

  it('seeds the hashtag and posts a root status', async () => {
    const created = { id: 'S1', content: '<p>x</p>' };
    api.statusCreate.mockResolvedValue(created);
    const onPosted = vi.fn();
    render(topicEditor(onPosted));

    const editor = screen.getByLabelText('editor');
    expect(editor).toHaveValue('#dnd ');
    fireEvent.change(editor, { target: { value: '#dnd Session 4 recap' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post topic' }));

    await waitFor(() => expect(onPosted).toHaveBeenCalledWith(created));
    const params = api.statusCreate.mock.calls[0][0];
    expect(params).toMatchObject({ status: '#dnd Session 4 recap' });
    expect(params).not.toHaveProperty('inReplyToId');
  });

  it('cannot post the bare hashtag seed', () => {
    render(topicEditor());
    expect(screen.getByRole('button', { name: 'Post topic' })).toBeDisabled();
  });

  it('restores the seed when a draft kept only a subject', () => {
    localStorage.setItem(
      'mastoforum_draft:new-topic:dnd',
      JSON.stringify({ content: '', spoilerText: 'CW', mode: 'prose' }),
    );
    render(topicEditor());
    expect(screen.getByLabelText('editor')).toHaveValue('#dnd ');
  });

  it('treats a returned status as posted even with a schedule time set', async () => {
    api.statusCreate.mockResolvedValue({ id: 'S2', content: '<p>x</p>' });
    const onPosted = vi.fn();
    render(topicEditor(onPosted));
    fireEvent.change(screen.getByLabelText('editor'), { target: { value: '#dnd now' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post topic' }));
    await waitFor(() => expect(onPosted).toHaveBeenCalledWith(expect.objectContaining({ id: 'S2' })));
  });

  it('reports a scheduled topic with null', async () => {
    api.statusCreate.mockResolvedValue({ id: 'Q1', scheduledAt: '2030-01-01T00:00:00Z', params: {} });
    const onPosted = vi.fn();
    render(topicEditor(onPosted));
    fireEvent.change(screen.getByLabelText('editor'), { target: { value: '#dnd later' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post topic' }));
    await waitFor(() => expect(onPosted).toHaveBeenCalledWith(null));
  });

  it('keeps a draft per board, ignoring the untouched seed', () => {
    const { unmount } = render(topicEditor());
    expect(localStorage.getItem('mastoforum_draft:new-topic:dnd')).toBeNull();
    fireEvent.change(screen.getByLabelText('editor'), { target: { value: '#dnd half done' } });
    unmount();

    render(topicEditor());
    expect(screen.getByLabelText('editor')).toHaveValue('#dnd half done');
    expect(screen.getByText('Draft restored')).toBeInTheDocument();
  });
});

describe('ReplyEditor require alt text', () => {
  async function attachUndescribed(container: HTMLElement, name = 'photo.png') {
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], name, { type: 'image/png' })] } });
    return (await screen.findByLabelText('Alt text')) as HTMLInputElement;
  }

  const requireAlt = (on: boolean) =>
    localStorage.setItem(
      'masto_settings',
      JSON.stringify({ defaultVisibility: 'public', requireAltText: on }),
    );

  it('blocks the post and focuses the empty alt field when the setting is on', async () => {
    requireAlt(true);
    const { container } = render(replyEditor({}));
    const alt = await attachUndescribed(container);
    fireEvent.change(screen.getByLabelText('editor'), { target: { value: 'hello' } });

    fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));

    expect(await screen.findByText(/Add alt text to photo\.png before posting/)).toBeInTheDocument();
    expect(alt).toHaveFocus();
    expect(alt).toHaveAttribute('data-invalid', 'true');
    expect(api.statusCreate).not.toHaveBeenCalled();
    expect(api.mediaUpdate).not.toHaveBeenCalled();
  });

  it('posts once the alt text is filled in', async () => {
    requireAlt(true);
    const { container } = render(replyEditor({}));
    const alt = await attachUndescribed(container);
    fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));
    await screen.findByText(/Add alt text to/);

    fireEvent.change(alt, { target: { value: 'A cat' } });
    expect(screen.queryByText(/Add alt text to/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));

    await waitFor(() => expect(api.statusCreate).toHaveBeenCalled());
  });

  it('lets undescribed media through when the setting is off', async () => {
    requireAlt(false);
    const { container } = render(replyEditor({}));
    await attachUndescribed(container);
    fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));

    await waitFor(() => expect(api.statusCreate).toHaveBeenCalled());
  });

  it('does not block a text-only reply', async () => {
    requireAlt(true);
    render(replyEditor({}));
    fireEvent.change(screen.getByLabelText('editor'), { target: { value: 'hi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));

    await waitFor(() => expect(api.statusCreate).toHaveBeenCalled());
  });
});

describe('ReplyEditor focal point', () => {
  async function attachPhoto(container: HTMLElement) {
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'photo.png', { type: 'image/png' })] },
    });
    await screen.findByLabelText('Alt text');
    return screen.getByRole('button', { name: /Set focal point for photo\.png/ });
  }

  function clickAt(frame: HTMLElement, clientX: number, clientY: number) {
    frame.getBoundingClientRect = () =>
      ({ left: 100, top: 50, width: 200, height: 100, right: 300, bottom: 150 }) as DOMRect;
    fireEvent.click(frame, { detail: 1, clientX, clientY });
  }

  it('sends the clicked focal point with the media update', async () => {
    const { container } = render(replyEditor({}));
    const frame = await attachPhoto(container);
    clickAt(frame, 100, 50);
    expect(screen.getByTestId('focal-marker')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('editor'), { target: { value: 'hi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));

    await waitFor(() => expect(api.statusCreate).toHaveBeenCalled());
    expect(api.mediaUpdate).toHaveBeenCalledWith({ focus: '-1.00,1.00' });
  });

  it('sends alt text and focus in one update', async () => {
    const { container } = render(replyEditor({}));
    const frame = await attachPhoto(container);
    clickAt(frame, 200, 100);
    fireEvent.change(screen.getByLabelText('Alt text'), { target: { value: 'A cat' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));

    await waitFor(() => expect(api.statusCreate).toHaveBeenCalled());
    expect(api.mediaUpdate).toHaveBeenCalledWith({ description: 'A cat', focus: '0.00,0.00' });
  });

  it('moves the focal point with the arrow keys and clears it', async () => {
    const { container } = render(replyEditor({}));
    const frame = await attachPhoto(container);
    fireEvent.keyDown(frame, { key: 'ArrowRight' });
    expect(screen.getByText(/Focal point set \(0\.1, 0\)/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear focal point' }));
    expect(screen.queryByTestId('focal-marker')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));

    await waitFor(() => expect(api.statusCreate).toHaveBeenCalled());
    expect(api.mediaUpdate).not.toHaveBeenCalled();
  });

  it('does not post, and names the file, when saving the focal point fails', async () => {
    api.mediaUpdate.mockRejectedValue(new Error('boom'));
    const { container } = render(replyEditor({}));
    const frame = await attachPhoto(container);
    clickAt(frame, 200, 100);
    fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));

    expect(await screen.findByText(/focal point for photo\.png/i)).toBeInTheDocument();
    expect(api.statusCreate).not.toHaveBeenCalled();
  });
});
