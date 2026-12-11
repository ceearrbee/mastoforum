import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import NewTopicModal from './NewTopicModal';
import { expectModalFooterActions, expectPassiveModal } from '../test/modalActions';

vi.mock('../utils/queries', () => ({
  useFollowedTags: () => ({ data: [{ name: 'dnd' }, { name: 'books' }] }),
}));
vi.mock('./ReplyEditor', () => ({
  default: ({
    tag,
    onCancel,
    onMediaChange,
  }: {
    tag: string;
    onCancel: () => void;
    onMediaChange?: (hasMedia: boolean) => void;
  }) => (
    <div data-testid="editor">
      editor for {tag}
      <button onClick={() => onMediaChange?.(true)}>attach</button>
      <button onClick={() => onMediaChange?.(false)}>detach</button>
      <button onClick={onCancel}>editor cancel</button>
    </div>
  ),
}));

const renderModal = (props: Partial<Parameters<typeof NewTopicModal>[0]> = {}) =>
  render(
    <MemoryRouter>
      <NewTopicModal open onClose={vi.fn()} {...props} />
    </MemoryRouter>,
  );

const confirmVisible = () =>
  screen.getByText('Discard attachments and poll?').closest('.cds--modal')!.classList.contains('is-visible');

describe('NewTopicModal', () => {
  it('posts straight into a fixed board without a picker', () => {
    renderModal({ tag: 'dnd' });
    expect(screen.queryByLabelText('Board (hashtag)')).toBeNull();
    expect(screen.getByTestId('editor')).toHaveTextContent('editor for dnd');
  });

  it('asks for a board, then opens the editor for it', () => {
    renderModal();
    expect(screen.queryByTestId('editor')).toBeNull();
    const field = screen.getByLabelText('Board (hashtag)');
    fireEvent.change(field, { target: { value: '#Books' } });
    fireEvent.blur(field);
    expect(screen.getByTestId('editor')).toHaveTextContent('editor for Books');
    expect(screen.getByText('New topic in #Books')).toBeInTheDocument();
  });

  it('offers followed boards as suggestions and pre-fills the suggested board', () => {
    const { container } = renderModal({ suggestedTag: 'dnd' });
    expect(screen.getByLabelText('Board (hashtag)')).toHaveValue('dnd');
    expect(screen.getByTestId('editor')).toHaveTextContent('editor for dnd');
    const options = [...container.ownerDocument.querySelectorAll('datalist option')];
    expect(options.map((o) => o.getAttribute('value'))).toEqual(['dnd', 'books']);
  });

  it('opens the editor as soon as a followed board is picked', () => {
    renderModal();
    fireEvent.change(screen.getByLabelText('Board (hashtag)'), { target: { value: 'books' } });
    expect(screen.getByTestId('editor')).toHaveTextContent('editor for books');
  });

  it('rejects a board name with spaces', () => {
    renderModal();
    const field = screen.getByLabelText('Board (hashtag)');
    fireEvent.change(field, { target: { value: 'my tag' } });
    fireEvent.blur(field);
    expect(screen.queryByTestId('editor')).toBeNull();
    expect(screen.getByText('Use letters, digits and underscores only.')).toBeInTheDocument();
  });
});

describe('NewTopicModal closing', () => {
  it('closes at once when the editor holds only text', () => {
    const onClose = vi.fn();
    renderModal({ tag: 'dnd', onClose });
    fireEvent.click(screen.getByRole('button', { name: 'editor cancel' }));
    fireEvent.click(screen.getAllByRole('button', { name: /^close$/i })[0]);
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(confirmVisible()).toBe(false);
  });

  it('asks before closing over attachments or a poll, from Cancel and from the close button', () => {
    const onClose = vi.fn();
    renderModal({ tag: 'dnd', onClose });
    fireEvent.click(screen.getByRole('button', { name: 'attach' }));

    fireEvent.click(screen.getByRole('button', { name: 'editor cancel' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(confirmVisible()).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(confirmVisible()).toBe(false);

    fireEvent.click(screen.getAllByRole('button', { name: /^close$/i })[0]);
    expect(onClose).not.toHaveBeenCalled();
    expect(confirmVisible()).toBe(true);
  });

  it('keeps editing on Cancel and closes on Discard', () => {
    const onClose = vi.fn();
    renderModal({ tag: 'dnd', onClose });
    fireEvent.click(screen.getByRole('button', { name: 'attach' }));
    fireEvent.click(screen.getByRole('button', { name: 'editor cancel' }));

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(confirmVisible()).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'editor cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(confirmVisible()).toBe(false);
  });

  it('closes at once again after the media is removed', () => {
    const onClose = vi.fn();
    renderModal({ tag: 'dnd', onClose });
    fireEvent.click(screen.getByRole('button', { name: 'attach' }));
    fireEvent.click(screen.getByRole('button', { name: 'detach' }));
    fireEvent.click(screen.getByRole('button', { name: 'editor cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('NewTopicModal footer contract', () => {
  it('passive topic modal: no footer, focus on the close button', async () => {
    renderModal({ tag: 'dnd' });
    await expectPassiveModal();
  });

  it('nested danger confirm over the passive modal: Discard/Cancel footer', async () => {
    renderModal({ tag: 'dnd' });
    fireEvent.click(screen.getByRole('button', { name: 'attach' }));
    fireEvent.click(screen.getByRole('button', { name: 'editor cancel' }));
    // Focus is not asserted: Carbon's wrapFocus re-wraps it across the two open
    // modals on a timeout, and jsdom (offsetParent always null) falls back to
    // body.focus(), so the result would depend on the jsdom artifact.
    await expectModalFooterActions({
      primary: 'Discard',
      secondary: 'Cancel',
      focus: 'none',
    });
  });
});
