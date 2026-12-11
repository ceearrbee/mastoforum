import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { mastodon } from 'masto';
import Board from './Board';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ client: undefined, credentials: { url: 'https://home.example', token: 't' } }),
}));

const tagInfo = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock('../hooks/api', () => ({
  useBoardTimeline: () => ({
    items: [],
    isLoading: false,
    error: null,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
  }),
  useTagInfo: () => ({ data: tagInfo.data, isError: false, error: null }),
  useThreadActivity: () => () => undefined,
  useLastReply: () => () => undefined,
}));
vi.mock('../components/PinBoardButton', () => ({
  default: ({ tag }: { tag: string }) => <button type="button">pin {tag}</button>,
}));
vi.mock('../components/NewTopicModal', () => ({ default: () => null }));

const day = (n: number, uses: string, accounts: string) => ({ day: String(n * 86400), uses, accounts });
const tag = (history: unknown) =>
  ({ name: 'dnd', following: false, history }) as unknown as mastodon.v1.Tag;

function renderBoard() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/board/dnd']}>
        <Routes>
          <Route path="/board/:tag" element={<Board />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => localStorage.clear());

describe('Board usage stats', () => {
  it('shows posts over the last 7 days and people on the busiest day', () => {
    tagInfo.data = tag(Array.from({ length: 7 }, (_, i) => day(10 - i, '3', '2')));
    renderBoard();
    expect(screen.getByText('21 posts this week, 2 people on the busiest day')).toBeInTheDocument();
  });

  it('hides the line when the server reports no history', () => {
    tagInfo.data = tag([]);
    renderBoard();
    expect(screen.queryByText(/this week/)).toBeNull();
  });

  it('hides the line while the tag is still loading', () => {
    tagInfo.data = undefined;
    renderBoard();
    expect(screen.queryByText(/this week/)).toBeNull();
  });

  it('offers the pin button for the board', () => {
    tagInfo.data = tag([]);
    renderBoard();
    expect(screen.getByRole('button', { name: 'pin dnd' })).toBeInTheDocument();
  });
});

describe('Board header', () => {
  it('keeps exactly one h1 with the board title and its header actions', () => {
    const { container } = renderBoard();
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(screen.getByRole('heading', { name: '#dnd' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'pin dnd' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New topic' })).toBeInTheDocument();
  });
});
