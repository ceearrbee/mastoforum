import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Editor } from 'codemirror';
import type { mastodon } from 'masto';
import EmojiPickerButton from './EmojiPickerButton';

afterEach(cleanup);

const emoji = (shortcode: string, category?: string) =>
  ({
    shortcode,
    url: `https://e.example/${shortcode}.png`,
    staticUrl: `https://e.example/${shortcode}.png`,
    visibleInPicker: true,
    category,
  }) as mastodon.v1.CustomEmoji;

const emojis = [emoji('blobcat', 'blobs'), emoji('catjam', 'memes'), emoji('party')];

function fakeEditor(before = '') {
  const cm = {
    getCursor: () => ({ line: 0, ch: before.length }),
    getLine: () => before,
    replaceSelection: vi.fn(),
    focus: vi.fn(),
  };
  return { cm, editor: cm as unknown as Editor };
}

describe('EmojiPickerButton', () => {
  it('opens a grouped grid and inserts the picked shortcode', () => {
    const { cm, editor } = fakeEditor();
    render(<EmojiPickerButton cm={editor} emojis={emojis} />);
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Emoji' }));
    expect(screen.getByRole('dialog', { name: 'Custom emoji' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'blobs' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Other' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: ':catjam:' }));

    expect(cm.replaceSelection).toHaveBeenCalledWith(':catjam: ');
    expect(cm.focus).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('spaces the emoji away from the word before the cursor', () => {
    const { cm, editor } = fakeEditor('hello');
    render(<EmojiPickerButton cm={editor} emojis={emojis} />);
    fireEvent.click(screen.getByRole('button', { name: 'Emoji' }));
    fireEvent.click(screen.getByRole('button', { name: ':party:' }));
    expect(cm.replaceSelection).toHaveBeenCalledWith(' :party: ');
  });

  it('filters by the search box', () => {
    const { editor } = fakeEditor();
    render(<EmojiPickerButton cm={editor} emojis={emojis} />);
    fireEvent.click(screen.getByRole('button', { name: 'Emoji' }));

    fireEvent.change(screen.getByLabelText('Search emoji'), { target: { value: 'jam' } });

    expect(screen.getByRole('button', { name: ':catjam:' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ':blobcat:' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Search emoji'), { target: { value: 'zzz' } });
    expect(screen.getByText('No emoji match.')).toBeInTheDocument();
  });

  it('closes on Escape and on an outside click', () => {
    const { editor } = fakeEditor();
    render(
      <div>
        <EmojiPickerButton cm={editor} emojis={emojis} />
        <p>outside</p>
      </div>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Emoji' }));
    fireEvent.keyDown(screen.getByLabelText('Search emoji'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Emoji' }));
    fireEvent.mouseDown(screen.getByText('outside'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
