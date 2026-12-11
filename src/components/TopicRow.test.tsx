import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { mastodon } from 'masto';
import TopicRow, { LONG_POST_CHARS } from './TopicRow';
import { markThreadSeen } from '../utils/readState';

function post(overrides: Partial<mastodon.v1.Status> = {}): mastodon.v1.Status {
  return {
    id: 't1',
    content: '<p>A long enough body to truncate eventually.</p>',
    spoilerText: '',
    createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    repliesCount: 7,
    tags: [
      { name: 'fediverse', url: '' },
      { name: 'forums', url: '' },
    ],
    account: {
      acct: 'ada@social',
      displayName: 'Ada Lovelace',
      username: 'ada',
      avatar: '',
    },
    ...overrides,
  } as unknown as mastodon.v1.Status;
}

describe('TopicRow', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('collapses a single expanded row without touching the list default', () => {
    const { container } = render(
      <MemoryRouter>
        <TopicRow post={post({ content: '<p>The whole body.</p>' })} expanded />
      </MemoryRouter>,
    );
    expect(container.querySelector('.post-content')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /collapse post/i }));
    expect(container.querySelector('.post-content')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /expand post/i }));
    expect(container.querySelector('.post-content')).not.toBeNull();
  });

  it('expands a single collapsed row without touching the list default', () => {
    const { container } = render(
      <MemoryRouter>
        <TopicRow post={post({ content: '<p>The whole body.</p>' })} />
      </MemoryRouter>,
    );
    expect(container.querySelector('.post-content')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /expand post/i }));
    expect(container.querySelector('.post-content')).toHaveTextContent('The whole body.');
  });

  it('shows only the title preview by default', () => {
    const { container } = render(
      <MemoryRouter>
        <TopicRow post={post({ spoilerText: 'My topic' })} />
      </MemoryRouter>,
    );
    expect(container.querySelector('.post-content')).toBeNull();
  });

  it('renders the full body when expanded', () => {
    const { container } = render(
      <MemoryRouter>
        <TopicRow
          post={post({ spoilerText: 'My topic', content: '<p>The whole body.</p>' })}
          expanded
        />
      </MemoryRouter>,
    );
    const body = container.querySelector('.post-content');
    expect(body).not.toBeNull();
    expect(body).toHaveTextContent('The whole body.');
  });

  it('styles tabletop blocks in the expanded body only when asked', () => {
    const dice = '<p>\u{1F3B2} 2d6+3 \u21D2 [4, 5] +3 = 12</p>';
    const plain = render(
      <MemoryRouter>
        <TopicRow post={post({ content: dice })} expanded />
      </MemoryRouter>,
    );
    expect(plain.container.querySelector('.tt-dice')).toBeNull();
    plain.unmount();

    const styled = render(
      <MemoryRouter>
        <TopicRow post={post({ content: dice })} expanded enhanceTabletop />
      </MemoryRouter>,
    );
    expect(styled.container.querySelector('.tt-dice')).not.toBeNull();
  });
  it('uses spoilerText as the title when set', () => {
    render(
      <MemoryRouter>
        <TopicRow post={post({ spoilerText: 'My topic' })} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 3, name: 'My topic' })).toBeInTheDocument();
  });

  it('falls back to a stripped, truncated content preview', () => {
    render(
      <MemoryRouter>
        <TopicRow post={post()} />
      </MemoryRouter>,
    );
    const heading = screen.getByRole('heading', { level: 3 });
    expect(heading.textContent).not.toContain('<');
    expect(heading.textContent?.length).toBeGreaterThan(0);
  });

  it('renders the reply count', () => {
    render(
      <MemoryRouter>
        <TopicRow post={post()} />
      </MemoryRouter>,
    );
    const row = screen.getByRole('article');
    expect(within(row).getByText('7')).toBeInTheDocument();
    expect(within(row).getByText(/Replies/i)).toBeInTheDocument();
  });

  describe('last seen activity', () => {
    const reply = (createdAt: string) =>
      ({
        id: 'r1',
        createdAt,
        account: { acct: 'bob@social', displayName: 'Bob Reply', username: 'bob', emojis: [] },
      }) as unknown as mastodon.v1.Status;

    const renderRow = (props: Partial<Parameters<typeof TopicRow>[0]> & { replies: number }) =>
      render(
        <MemoryRouter>
          <TopicRow post={post({ repliesCount: props.replies })} lastReply={props.lastReply} />
        </MemoryRouter>,
      );

    it('shows the last cached reply author and time under an accessible label', () => {
      renderRow({
        replies: 3,
        lastReply: reply(new Date(Date.now() - 5 * 60 * 1000).toISOString()),
      });
      const cell = screen.getByTitle(/last seen activity/i);
      expect(cell).toHaveTextContent(/last seen activity/i);
      expect(cell).toHaveTextContent('Bob Reply');
      expect(cell).toHaveTextContent('5m ago');
    });

    it('says "no replies yet" when the topic has none', () => {
      renderRow({ replies: 0 });
      expect(screen.getByTitle(/last seen activity/i)).toHaveTextContent('no replies yet');
    });

    it('shows nothing extra when replies exist but none are cached', () => {
      renderRow({ replies: 4 });
      expect(screen.queryByTitle(/last seen activity/i)).toBeNull();
      expect(screen.queryByText(/no replies yet/i)).toBeNull();
    });

    it('prefers a cached reply over a stale zero count', () => {
      renderRow({ replies: 0, lastReply: reply(new Date().toISOString()) });
      expect(screen.queryByText(/no replies yet/i)).toBeNull();
      expect(screen.getByTitle(/last seen activity/i)).toHaveTextContent('Bob Reply');
    });
  });

  it('renders tag chips, excluding the active board tag', () => {
    render(
      <MemoryRouter>
        <TopicRow post={post()} hideTag="fediverse" />
      </MemoryRouter>,
    );
    expect(screen.queryByText('#fediverse')).toBeNull();
    expect(screen.getByText('#forums')).toBeInTheDocument();
  });

  it('links to the topic id, URL-encoded', () => {
    render(
      <MemoryRouter>
        <TopicRow post={post({ id: 'has/slash' })} />
      </MemoryRouter>,
    );
    const links = screen.getAllByRole('link');
    // First link is the title link, which carries the thread href.
    expect(links[0].getAttribute('href')).toBe('/thread/has%2Fslash');
  });

  it('renders images when expanded', () => {
    const { container } = render(
      <MemoryRouter>
        <TopicRow
          post={post({
            content: '<p>A post with a photo.</p>',
            mediaAttachments: [
              {
                id: 'm1',
                type: 'image',
                previewUrl: 'https://img.example/preview.jpg',
                url: 'https://img.example/full.jpg',
                description: 'A beautiful sunset',
              } as mastodon.v1.MediaAttachment,
            ],
          })}
          expanded
        />
      </MemoryRouter>,
    );
    const img = screen.getByRole('img', { name: 'A beautiful sunset' });
    expect(img).toBeInTheDocument();
    expect(img).toHaveAttribute('src', 'https://img.example/preview.jpg');
    expect(screen.getByText('A beautiful sunset')).toBeInTheDocument();
    expect(container.querySelector('.post-content')).toHaveTextContent('A post with a photo.');
  });

  it('does not render images when collapsed', () => {
    render(
      <MemoryRouter>
        <TopicRow
          post={post({
            content: '<p>A post with a photo.</p>',
            mediaAttachments: [
              {
                id: 'm1',
                type: 'image',
                previewUrl: 'https://img.example/preview.jpg',
                url: 'https://img.example/full.jpg',
                description: 'A beautiful sunset',
              } as mastodon.v1.MediaAttachment,
            ],
          })}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('img', { name: 'A beautiful sunset' })).toBeNull();
  });

  it('allows expanding an image-only post and renders its images', () => {
    const { container } = render(
      <MemoryRouter>
        <TopicRow
          post={post({
            content: '',
            mediaAttachments: [
              {
                id: 'm1',
                type: 'image',
                previewUrl: 'https://img.example/photo.png',
                url: 'https://img.example/photo.png',
                description: 'Photo only',
              } as mastodon.v1.MediaAttachment,
            ],
          })}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('img', { name: 'Photo only' })).toBeNull();
    const toggle = screen.getByRole('button', { name: /expand post/i });
    fireEvent.click(toggle);

    const img = screen.getByRole('img', { name: 'Photo only' });
    expect(img).toBeInTheDocument();
    expect(container.querySelector('.post-content')).toBeNull();
  });
});

describe('TopicRow new-reply tag', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders a Carbon green tag naming the unread count', () => {
    markThreadSeen('t1', 4);
    const { container } = render(
      <MemoryRouter>
        <TopicRow post={post({ repliesCount: 7 })} />
      </MemoryRouter>,
    );
    const tag = container.querySelector('.cds--tag--green');
    expect(tag).not.toBeNull();
    expect(tag).toHaveTextContent('+3 new');
    expect(screen.getByText('3 new replies')).toBeInTheDocument();
  });

  it('shows no tag for a thread with nothing unread', () => {
    markThreadSeen('t1', 7);
    const { container } = render(
      <MemoryRouter>
        <TopicRow post={post({ repliesCount: 7 })} />
      </MemoryRouter>,
    );
    expect(container.querySelector('.cds--tag')).toBeNull();
  });
});

// jsdom does no layout, so report a clamped body whose content overflows it.
const layoutDescriptors = {
  scrollHeight: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight'),
  clientHeight: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight'),
};

function mockBodyOverflow() {
  const heightOf = (value: number) => ({
    configurable: true,
    get(this: HTMLElement) {
      return typeof this.className === 'string' && this.className.includes('bodyWrap') ? value : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', heightOf(420));
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', heightOf(176));
}

function restoreLayout() {
  for (const [name, descriptor] of Object.entries(layoutDescriptors)) {
    if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor);
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
  }
}

describe('TopicRow detail modes', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    restoreLayout();
  });

  it('respects detail="titles", detail="expanded", and detail="full"', () => {
    const titlesView = render(
      <MemoryRouter>
        <TopicRow post={post({ content: '<p>Inline body</p>' })} detail="titles" />
      </MemoryRouter>,
    );
    expect(titlesView.container.querySelector('.post-content')).toBeNull();
    titlesView.unmount();

    const expandedView = render(
      <MemoryRouter>
        <TopicRow post={post({ content: '<p>Inline body</p>' })} detail="expanded" />
      </MemoryRouter>,
    );
    expect(expandedView.container.querySelector('.post-content')).toHaveTextContent('Inline body');
    expect(expandedView.container.querySelector('[class*="bodyClamped"]')).not.toBeNull();
    expandedView.unmount();

    const fullView = render(
      <MemoryRouter>
        <TopicRow post={post({ content: '<p>Inline body</p>' })} detail="full" />
      </MemoryRouter>,
    );
    expect(fullView.container.querySelector('.post-content')).toHaveTextContent('Inline body');
    expect(fullView.container.querySelector('[class*="bodyClamped"]')).toBeNull();
    expect(screen.queryByRole('button', { name: /show more/i })).toBeNull();
  });

  it('does not show "Show more" for a short post without large media in expanded mode', () => {
    render(
      <MemoryRouter>
        <TopicRow post={post({ content: '<p>Short post.</p>' })} detail="expanded" />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('button', { name: /show more/i })).toBeNull();
  });

  it('shows "Show more" when body overflows in expanded mode and toggles clamping', async () => {
    mockBodyOverflow();

    const { container } = render(
      <MemoryRouter>
        <TopicRow
          post={post({ content: '<p>Very long post body.</p>' })}
          detail="expanded"
        />
      </MemoryRouter>,
    );

    const showMore = await waitFor(() => screen.getByRole('button', { name: /show more/i }));
    expect(showMore).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelector('[class*="bodyClamped"]')).not.toBeNull();

    fireEvent.click(showMore);
    const showLess = screen.getByRole('button', { name: /show less/i });
    expect(showLess).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelector('[class*="bodyClamped"]')).toBeNull();

    fireEvent.click(showLess);
    expect(screen.getByRole('button', { name: /show more/i })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(container.querySelector('[class*="bodyClamped"]')).not.toBeNull();
  });

  it('condenses portrait or >4 media in expanded mode and reveals all on "Show more"', () => {
    const portraitPost = post({
      content: '<p>Portrait photo</p>',
      mediaAttachments: [
        {
          id: 'm1',
          type: 'image',
          previewUrl: 'https://img.example/p1.jpg',
          url: 'https://img.example/f1.jpg',
          description: 'Tall photo',
          meta: { original: { width: 600, height: 1800, aspect: 0.33, size: '600x1800' } },
        } as mastodon.v1.MediaAttachment,
      ],
    });

    const portraitView = render(
      <MemoryRouter>
        <TopicRow post={portraitPost} detail="expanded" />
      </MemoryRouter>,
    );
    expect(portraitView.container.querySelector('[class*="listCompact"]')).not.toBeNull();
    const toggle = screen.getByRole('button', { name: /show more/i });
    fireEvent.click(toggle);
    expect(portraitView.container.querySelector('[class*="listCompact"]')).toBeNull();
    expect(screen.getByRole('button', { name: /show less/i })).toBeInTheDocument();
    portraitView.unmount();

    const multiMediaPost = post({
      content: '<p>Gallery</p>',
      mediaAttachments: Array.from({ length: 5 }, (_, i) => ({
        id: `m${i + 1}`,
        type: 'image',
        previewUrl: `https://img.example/p${i + 1}.jpg`,
        url: `https://img.example/f${i + 1}.jpg`,
        description: `Image ${i + 1}`,
      })) as unknown as mastodon.v1.MediaAttachment[],
    });

    render(
      <MemoryRouter>
        <TopicRow post={multiMediaPost} detail="expanded" />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole('img')).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: /show more/i }));
    expect(screen.getAllByRole('img')).toHaveLength(5);
  });

  it('hides media when showMedia is false and allows per-post reveal and hide', () => {
    const mediaPost = post({
      content: '<p>Short post.</p>',
      mediaAttachments: [
        {
          id: 'm1',
          type: 'image',
          previewUrl: 'https://img.example/p1.jpg',
          url: 'https://img.example/f1.jpg',
          description: 'Tall photo',
          meta: { original: { width: 600, height: 1800, aspect: 0.33, size: '600x1800' } },
        } as mastodon.v1.MediaAttachment,
      ],
    });

    const { container } = render(
      <MemoryRouter>
        <TopicRow post={mediaPost} detail="expanded" showMedia={false} />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('button', { name: /show more/i })).toBeNull();

    const revealBtn = screen.getByRole('button', { name: 'Show image' });
    expect(revealBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(revealBtn);

    expect(screen.getByRole('img', { name: 'Tall photo' })).toBeInTheDocument();
    expect(container.querySelector('[class*="listCompact"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: /show more/i })).toBeInTheDocument();

    const hideBtn = screen.getByRole('button', { name: 'Hide media' });
    expect(hideBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(hideBtn);

    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show image' })).toBeInTheDocument();
  });

  it('uses type-specific media reveal labels in showMedia={false} mode', () => {
    const multiImage = post({
      mediaAttachments: [
        { id: 'm1', type: 'image', previewUrl: 'https://img.example/1.jpg', url: 'https://img.example/1.jpg' },
        { id: 'm2', type: 'image', previewUrl: 'https://img.example/2.jpg', url: 'https://img.example/2.jpg' },
      ] as unknown as mastodon.v1.MediaAttachment[],
    });
    const videoPost = post({
      id: 't2',
      mediaAttachments: [
        { id: 'v1', type: 'video', previewUrl: 'https://vid.example/p.jpg', url: 'https://vid.example/v.mp4' },
      ] as unknown as mastodon.v1.MediaAttachment[],
    });
    const mixedPost = post({
      id: 't3',
      mediaAttachments: [
        { id: 'm1', type: 'image', previewUrl: 'https://img.example/1.jpg', url: 'https://img.example/1.jpg' },
        { id: 'v1', type: 'video', previewUrl: 'https://vid.example/p.jpg', url: 'https://vid.example/v.mp4' },
      ] as unknown as mastodon.v1.MediaAttachment[],
    });

    const view = render(
      <MemoryRouter>
        <TopicRow post={multiImage} detail="full" showMedia={false} />
        <TopicRow post={videoPost} detail="full" showMedia={false} />
        <TopicRow post={mixedPost} detail="full" showMedia={false} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: 'Show 2 images' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show video' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show 2 media items' })).toBeInTheDocument();
    view.unmount();
  });

  it('shows a warn filter title in place of the topic title and starts collapsed', () => {
    const filtered = [
      { filter: { title: 'Spoilers', filterAction: 'warn' }, keywordMatches: null, statusMatches: null },
    ] as never;
    const { container } = render(
      <MemoryRouter>
        <TopicRow post={post({ content: '<p>Secret.</p>', filtered })} expanded />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Filtered: Spoilers' })).toBeInTheDocument();
    expect(container.querySelector('.post-content')).toBeNull();
  });

  it('renders nothing for a hide filter match', () => {
    const filtered = [
      { filter: { title: 'Politics', filterAction: 'hide' }, keywordMatches: null, statusMatches: null },
    ] as never;
    const { container } = render(
      <MemoryRouter>
        <TopicRow post={post({ filtered })} />
      </MemoryRouter>,
    );
    expect(container.querySelector('article')).toBeNull();
  });
});

describe('long-post disclosure', () => {
  beforeEach(mockBodyOverflow);
  afterEach(restoreLayout);

  it('clamps a very long post by default and keeps its content in the DOM for find-in-page', async () => {
    const long = `<p>${'Once upon a time in a distant land there lived a dragon. '.repeat(40)}</p>`;
    const { container } = render(
      <MemoryRouter>
        <TopicRow post={post({ content: long })} expanded />
      </MemoryRouter>,
    );
    // Content stays rendered (findable by browser find), just visually clamped.
    expect(container.querySelector('.post-content')).not.toBeNull();
    expect(container.textContent).toContain('lived a dragon');
    expect(container.querySelector('[class*="bodyClamped"]')).not.toBeNull();
    const showMore = await screen.findByRole('button', { name: /show more/i });
    expect(showMore).toHaveAttribute('aria-expanded', 'false');
  });

  it('reveals the full post on demand', async () => {
    const long = `<p>${'Once upon a time in a distant land there lived a dragon. '.repeat(40)}</p>`;
    const { container } = render(
      <MemoryRouter>
        <TopicRow post={post({ content: long })} expanded />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /show more/i }));
    expect(screen.getByRole('button', { name: /show less/i })).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelector('[class*="bodyClamped"]')).toBeNull();
  });

  it.each([
    [LONG_POST_CHARS, false],
    [LONG_POST_CHARS + 1, true],
  ])('with %i characters of text, clamped is %s', async (length, clamped) => {
    const { container } = render(
      <MemoryRouter>
        <TopicRow post={post({ content: `<p>${'a'.repeat(length)}</p>` })} expanded />
      </MemoryRouter>,
    );
    expect(container.querySelector('[class*="bodyClamped"]') !== null).toBe(clamped);
    // An unclamped body is never measured, so only the clamped case waits.
    if (clamped) await screen.findByRole('button', { name: /show more/i });
    else expect(screen.queryByRole('button', { name: /show more/i })).toBeNull();
  });

  it('does not clamp short posts', () => {
    const { container } = render(
      <MemoryRouter>
        <TopicRow post={post({ content: '<p>Short and sweet.</p>' })} expanded />
      </MemoryRouter>,
    );
    expect(container.querySelector('[class*="bodyClamped"]')).toBeNull();
    expect(screen.queryByRole('button', { name: /show more/i })).toBeNull();
  });
});
