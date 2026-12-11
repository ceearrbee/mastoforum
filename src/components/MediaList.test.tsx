import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { mastodon } from 'masto';
import MediaList, { isMediaCondensed } from './MediaList';
import { expectPassiveModal } from '../test/modalActions';

function imageAttachment(overrides: Partial<mastodon.v1.MediaAttachment> = {}): mastodon.v1.MediaAttachment {
  return {
    id: 'm1',
    type: 'image',
    previewUrl: 'https://img.example/preview1.jpg',
    url: 'https://img.example/full1.jpg',
    description: 'First photo',
    meta: {},
    ...overrides,
  } as mastodon.v1.MediaAttachment;
}

describe('MediaList inline lightbox', () => {
  it('renders image thumbnail as a button with alt description', () => {
    render(<MediaList media={[imageAttachment()]} />);

    const img = screen.getByRole('img', { name: 'First photo' });
    expect(img).toBeInTheDocument();
    expect(img).toHaveAttribute('src', 'https://img.example/preview1.jpg');

    const button = screen.getByRole('button', { name: 'First photo' });
    expect(button).toBeInTheDocument();
  });

  it('opens lightbox modal inline when clicking an image thumbnail', () => {
    render(<MediaList media={[imageAttachment()]} />);

    // Before click, modal content is not in document
    expect(screen.queryByRole('dialog')).toBeNull();

    // Click thumbnail button
    fireEvent.click(screen.getByRole('button', { name: 'First photo' }));

    // Modal dialog is now open
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();

    // Full-resolution image is shown inside the dialog
    const modalImages = screen.getAllByRole('img', { name: 'First photo' });
    const fullImg = modalImages.find((el) => el.getAttribute('src') === 'https://img.example/full1.jpg');
    expect(fullImg).toBeDefined();

    // "Open original" link is present with target="_blank"
    const originalLink = screen.getByRole('link', { name: 'Open original' });
    expect(originalLink).toHaveAttribute('href', 'https://img.example/full1.jpg');
    expect(originalLink).toHaveAttribute('target', '_blank');

    // Close button dismisses modal
    const closeBtn = screen.getByRole('button', { name: /close/i });
    fireEvent.click(closeBtn);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('supports cycling through multiple images via Next/Previous buttons and arrow keys', () => {
    const images = [
      imageAttachment({ id: 'm1', url: 'https://img.example/full1.jpg', description: 'First photo' }),
      imageAttachment({ id: 'm2', url: 'https://img.example/full2.jpg', description: 'Second photo' }),
    ];

    render(<MediaList media={images} />);

    // Open first image
    fireEvent.click(screen.getByRole('button', { name: 'First photo' }));

    expect(screen.getByText('1 of 2')).toBeInTheDocument();
    expect(screen.getByText('First photo', { selector: 'p' })).toBeInTheDocument();

    // Click Next
    fireEvent.click(screen.getByRole('button', { name: 'Next image' }));
    expect(screen.getByText('2 of 2')).toBeInTheDocument();
    expect(screen.getByText('Second photo', { selector: 'p' })).toBeInTheDocument();

    // Click Prev
    fireEvent.click(screen.getByRole('button', { name: 'Previous image' }));
    expect(screen.getByText('1 of 2')).toBeInTheDocument();
    expect(screen.getByText('First photo', { selector: 'p' })).toBeInTheDocument();

    // Press ArrowRight keyboard shortcut
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText('2 of 2')).toBeInTheDocument();

    // Press ArrowLeft keyboard shortcut
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByText('1 of 2')).toBeInTheDocument();
  });

  it('renders video and audio attachments without lightbox buttons', () => {
    const mixed = [
      { id: 'v1', type: 'video', url: 'https://vid.example/v.mp4', description: 'Sample video' } as mastodon.v1.MediaAttachment,
      { id: 'a1', type: 'audio', url: 'https://aud.example/a.mp3', description: 'Sample audio' } as mastodon.v1.MediaAttachment,
    ];

    const { container } = render(<MediaList media={mixed} />);

    expect(container.querySelector('video')).toHaveAttribute('src', 'https://vid.example/v.mp4');
    expect(container.querySelector('audio')).toHaveAttribute('src', 'https://aud.example/a.mp3');
  });
});

describe('MediaList compact mode', () => {
  it('applies single-item and multi-item compact classes', () => {
    const single = render(<MediaList media={[imageAttachment()]} compact />);
    const singleList = single.container.firstElementChild;
    expect(singleList?.className).toMatch(/listCompactSingle/);
    expect(singleList?.className).not.toMatch(/listCompactGrid/);
    single.unmount();

    const multi = render(
      <MediaList
        media={[imageAttachment({ id: 'm1' }), imageAttachment({ id: 'm2' })]}
        compact
      />,
    );
    const multiList = multi.container.firstElementChild;
    expect(multiList?.className).toMatch(/listCompactGrid/);
    expect(multiList?.className).not.toMatch(/listCompactSingle/);
  });

  it('applies objectPosition from meta.focus only in compact mode', () => {
    const withFocus = imageAttachment({
      meta: { focus: { x: -0.5, y: 0.5 } },
    });
    const compactView = render(<MediaList media={[withFocus]} compact />);
    expect(screen.getByRole('img', { name: 'First photo' }).style.objectPosition).toBe(
      '25.0% 25.0%',
    );
    compactView.unmount();

    const edgeFocus = imageAttachment({
      meta: { focus: { x: 1, y: -1 } },
    });
    const edgeView = render(<MediaList media={[edgeFocus]} compact />);
    expect(screen.getByRole('img', { name: 'First photo' }).style.objectPosition).toBe(
      '100.0% 100.0%',
    );
    edgeView.unmount();

    render(<MediaList media={[withFocus]} />);
    expect(screen.getByRole('img', { name: 'First photo' }).style.objectPosition).toBe('');
  });

  it('caps compact previews at 4 items and keeps all images in lightbox', () => {
    const sixImages = Array.from({ length: 6 }, (_, i) =>
      imageAttachment({
        id: `m${i + 1}`,
        previewUrl: `https://img.example/p${i + 1}.jpg`,
        url: `https://img.example/f${i + 1}.jpg`,
        description: `Photo ${i + 1}`,
      }),
    );

    render(<MediaList media={sixImages} compact />);

    expect(screen.getAllByRole('img')).toHaveLength(4);
    expect(screen.getByText('+2 more attachments')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Photo 1' }));
    expect(screen.getByText('1 of 6')).toBeInTheDocument();
  });
});

describe('isMediaCondensed', () => {
  it('returns false for a single landscape image with short alt text', () => {
    expect(
      isMediaCondensed([
        imageAttachment({
          description: 'Short alt',
          meta: { original: { width: 1200, height: 800, aspect: 1.5, size: '1200x800' } },
        }),
      ]),
    ).toBe(false);
  });

  it('returns true for portrait media', () => {
    expect(
      isMediaCondensed([
        imageAttachment({
          meta: { original: { width: 600, height: 1200, aspect: 0.5, size: '600x1200' } },
        }),
      ]),
    ).toBe(true);
  });

  it('returns true when more than 4 items are attached', () => {
    const five = Array.from({ length: 5 }, (_, i) => imageAttachment({ id: `m${i}` }));
    expect(isMediaCondensed(five)).toBe(true);
  });

  it('returns true for long alt text', () => {
    expect(
      isMediaCondensed([
        imageAttachment({
          description: 'a'.repeat(121),
        }),
      ]),
    ).toBe(true);
  });

  it('returns true for multiple tall images', () => {
    const twoTall = [
      imageAttachment({
        id: 'm1',
        meta: { original: { width: 800, height: 600, aspect: 1.33, size: '800x600' } },
      }),
      imageAttachment({
        id: 'm2',
        meta: { original: { width: 800, height: 600, aspect: 1.33, size: '800x600' } },
      }),
    ];
    expect(isMediaCondensed(twoTall)).toBe(true);
  });

  it('returns false for audio only', () => {
    expect(
      isMediaCondensed([
        {
          id: 'a1',
          type: 'audio',
          url: 'https://aud.example/a.mp3',
          previewUrl: '',
          description: 'Audio clip',
        } as mastodon.v1.MediaAttachment,
      ]),
    ).toBe(false);
  });
});

describe('MediaList lightbox footer contract', () => {
  it('passive lightbox: no footer, focus on the close button', async () => {
    render(<MediaList media={[imageAttachment()]} />);
    fireEvent.click(screen.getByRole('button', { name: 'First photo' }));
    await expectPassiveModal();
  });
});
