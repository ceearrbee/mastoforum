import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { mastodon } from 'masto';
import BoardIndex from './BoardIndex';
import type { BoardIndexEntry } from '../hooks/api/useBoardIndex';

const entries = vi.hoisted(() => ({ value: [] as BoardIndexEntry[] }));
vi.mock('../hooks/api/useBoardIndex', () => ({
  BOARD_INDEX_LIMIT: 2,
  useBoardIndex: () => entries.value,
}));

const tag = (name: string) => ({ name, history: [] }) as unknown as mastodon.v1.Tag;
const topic = {
  id: 's1',
  createdAt: '2026-01-02T00:00:00Z',
  content: '<p>Session 4 recap</p>',
  spoilerText: '',
  account: { acct: 'ada@social' },
} as unknown as mastodon.v1.Status;

afterEach(() => localStorage.clear());

describe('BoardIndex', () => {
  it('lists boards with today count, newest topic and a new-topics marker', () => {
    entries.value = [
      { tag: tag('dnd'), usesToday: 3, newestTopic: topic, isLoading: false },
      { tag: tag('quiet'), usesToday: 1, newestTopic: null, isLoading: false },
    ];
    render(
      <MemoryRouter>
        <BoardIndex tags={[tag('dnd'), tag('quiet'), tag('extra')]} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: '#dnd' })).toHaveAttribute('href', '/board/dnd');
    expect(screen.getByText('3 posts today')).toBeInTheDocument();
    expect(screen.getByText('1 post today')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Session 4 recap' })).toHaveAttribute(
      'href',
      '/thread/s1',
    );
    expect(screen.getAllByText('(new topics)')).toHaveLength(1);
    expect(screen.getByText('No topics yet')).toBeInTheDocument();
    // Boards past the limit fall back to plain pills.
    expect(screen.getByText(/extra/)).toBeInTheDocument();
  });

  it('drops the marker once the board was visited after its newest topic', () => {
    localStorage.setItem('board_visits', JSON.stringify({ dnd: Date.parse('2026-01-03') }));
    entries.value = [{ tag: tag('dnd'), usesToday: 0, newestTopic: topic, isLoading: false }];
    render(
      <MemoryRouter>
        <BoardIndex tags={[tag('dnd')]} />
      </MemoryRouter>,
    );
    expect(screen.queryByText('(new topics)')).toBeNull();
  });
});
