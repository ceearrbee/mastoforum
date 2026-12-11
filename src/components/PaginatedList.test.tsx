import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import PaginatedList from './PaginatedList';

const base = {
  items: [] as unknown[],
  isLoading: false,
  error: null,
  errorTitle: 'Failed to load things',
  emptyMessage: 'Nothing here yet.',
  hasNextPage: false,
  isFetchingNextPage: false,
  fetchNextPage: vi.fn(),
};

describe('PaginatedList', () => {
  it('renders a skeleton while loading, and no empty state', () => {
    const { container } = render(
      <PaginatedList {...base} isLoading skeletonRows={3}>
        <ul data-testid="rows" />
      </PaginatedList>,
    );
    expect(container.querySelector('.cds--skeleton__text')).not.toBeNull();
    expect(screen.queryByText('Nothing here yet.')).toBeNull();
  });

  it('renders the error notification with the page title and message', () => {
    render(
      <PaginatedList {...base} error={new Error('boom')}>
        <ul />
      </PaginatedList>,
    );
    expect(screen.getByText('Failed to load things')).toBeInTheDocument();
    expect(screen.getByText('boom')).toBeInTheDocument();
  });

  it('renders the empty state only when not loading with no items', () => {
    render(
      <PaginatedList {...base}>
        <ul data-testid="rows" />
      </PaginatedList>,
    );
    expect(screen.getByText('Nothing here yet.')).toBeInTheDocument();
  });

  it('renders the page list markup when there are items', () => {
    render(
      <PaginatedList {...base} items={[1, 2, 3]}>
        <ul data-testid="rows">
          <li>row</li>
        </ul>
      </PaginatedList>,
    );
    expect(screen.getByTestId('rows')).toBeInTheDocument();
    expect(screen.getByText('row')).toBeInTheDocument();
    expect(screen.queryByText('Nothing here yet.')).toBeNull();
  });

  it('offers Load more only when there is a next page, and fetches on click', () => {
    const fetchNextPage = vi.fn();
    const first = render(
      <PaginatedList {...base} items={[1]} fetchNextPage={fetchNextPage}>
        <ul />
      </PaginatedList>,
    );
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    first.unmount();

    render(
      <PaginatedList {...base} items={[1]} hasNextPage fetchNextPage={fetchNextPage}>
        <ul />
      </PaginatedList>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });

  it('disables Load more and shows progress while fetching the next page', () => {
    render(
      <PaginatedList {...base} items={[1]} hasNextPage isFetchingNextPage fetchNextPage={vi.fn()}>
        <ul />
      </PaginatedList>,
    );
    const button = screen.getByRole('button', { name: 'Loading…' });
    expect(button).toBeDisabled();
  });
});
