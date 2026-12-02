import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { mastodon } from 'masto';
import AsideLayout from './AsideLayout';
import BoardFacts from './BoardFacts';
import ThreadFacts from './ThreadFacts';
import { ASIDE_BREAKPOINT } from '../config';

function viewport(widthPx: number) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query);
    return {
      matches: min ? widthPx >= Number(min[1]) : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
  }) as unknown as typeof window.matchMedia;
}

afterEach(() => {
  cleanup();
  // @ts-expect-error restoring jsdom's lack of matchMedia
  delete window.matchMedia;
});

describe('AsideLayout', () => {
  const page = (
    <AsideLayout aside={<p>side content</p>} label="Side">
      <p>main content</p>
    </AsideLayout>
  );

  it('renders the children alone below the breakpoint', () => {
    viewport(ASIDE_BREAKPOINT - 1);
    const { container } = render(page);
    expect(screen.getByText('main content')).toBeInTheDocument();
    expect(screen.queryByText('side content')).toBeNull();
    expect(container.querySelector('[data-aside-layout]')).toBeNull();
  });

  it('keeps the page mounted when the viewport crosses the breakpoint', () => {
    viewport(ASIDE_BREAKPOINT - 1);
    const fresh = () => (
      <AsideLayout aside={<p>side content</p>} label="Side">
        <p>main content</p>
      </AsideLayout>
    );
    const { rerender } = render(fresh());
    const main = screen.getByText('main content');
    viewport(ASIDE_BREAKPOINT);
    rerender(fresh());
    expect(screen.getByText('side content')).toBeInTheDocument();
    expect(screen.getByText('main content')).toBe(main);
  });

  it('renders the children alone where matchMedia does not exist', () => {
    render(page);
    expect(screen.queryByText('side content')).toBeNull();
  });

  it('adds a labelled aside beside the children from the breakpoint up', () => {
    viewport(ASIDE_BREAKPOINT);
    const { container } = render(page);
    expect(container.querySelector('[data-aside-layout]')).not.toBeNull();
    expect(screen.getByRole('complementary', { name: 'Side' })).toHaveTextContent('side content');
    expect(screen.getByText('main content')).toBeInTheDocument();
  });
});

const account = (id: string, name: string) =>
  ({ id, acct: id, username: id, displayName: name, avatar: '', emojis: [] }) as unknown as mastodon.v1.Account;
const status = (id: string, who: mastodon.v1.Account, createdAt: string) =>
  ({ id, account: who, createdAt, content: '', emojis: [] }) as unknown as mastodon.v1.Status;

describe('ThreadFacts', () => {
  const ada = account('ada', 'Ada');
  const bob = account('bob', 'Bob');
  const data = {
    ancestors: [],
    mainPost: status('root', ada, new Date(Date.now() - 3_600_000).toISOString()),
    descendants: [
      status('r1', bob, new Date(Date.now() - 1_800_000).toISOString()),
      status('r2', bob, new Date(Date.now() - 600_000).toISOString()),
    ],
  };

  it('lists board, replies, participants and last reply', () => {
    render(
      <MemoryRouter>
        <ThreadFacts data={data} board="dnd" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: '#dnd' })).toHaveAttribute('href', '/board/dnd');
    expect(screen.getByText('Replies').nextElementSibling).toHaveTextContent('2');
    expect(screen.getByText('Participants', { selector: 'dt' }).nextElementSibling).toHaveTextContent('2');
    expect(screen.getByText('Last reply').nextElementSibling).toHaveTextContent('10m ago');
    expect(screen.getByRole('list', { name: 'Participants' })).toHaveTextContent('Bob');
  });

  it('shows Watch only when the page can toggle it', () => {
    const onToggle = vi.fn();
    const { rerender } = render(
      <MemoryRouter>
        <ThreadFacts data={data} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('button', { name: /watch/i })).toBeNull();
    rerender(
      <MemoryRouter>
        <ThreadFacts data={data} watching onToggleWatch={onToggle} />
      </MemoryRouter>,
    );
    const button = screen.getByRole('button', { name: 'Stop watching' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    button.click();
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});

vi.mock('./TrendingPanel', () => ({
  default: ({ parts }: { parts?: string[] }) => <p>trending {parts?.join('+') ?? 'all'}</p>,
}));

describe('BoardFacts', () => {
  const day = (n: number) => ({ day: String(n * 86400), uses: '3', accounts: '2' });
  const info = {
    name: 'dnd',
    following: true,
    history: Array.from({ length: 7 }, (_, i) => day(10 - i)),
  } as unknown as mastodon.v1.Tag;

  it('shows the weekly figures and trending tags', () => {
    render(<BoardFacts tag="dnd" info={info} />);
    expect(screen.getByText('Posts this week').nextElementSibling).toHaveTextContent('21');
    expect(screen.getByText('People on the busiest day').nextElementSibling).toHaveTextContent('2');
    expect(screen.getByText('You follow it').nextElementSibling).toHaveTextContent('Yes');
    expect(screen.getByText('trending tags')).toBeInTheDocument();
  });

  it('leaves out the follow state for a guest and says so when there are no figures', () => {
    render(<BoardFacts tag="dnd" info={{ ...info, following: undefined, history: [] } as never} />);
    expect(screen.queryByText('You follow it')).toBeNull();
    expect(screen.getByText(/no usage figures/i)).toBeInTheDocument();
  });
});
