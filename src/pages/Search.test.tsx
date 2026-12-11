import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import Search from './Search';

const api = vi.hoisted(() => ({ search: vi.fn() }));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    client: { v2: { search: { list: api.search } } },
    credentials: { url: 'https://home.example', token: 't' },
  }),
}));

function renderSearch(url: string) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <Search />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  api.search.mockResolvedValue({ accounts: [], statuses: [], hashtags: [] });
});

describe('Search page', () => {
  it('shows the search title and empty hint when there is no query', () => {
    const { container } = renderSearch('/search');
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Search' })).toBeInTheDocument();
    expect(screen.getByText('Type a query in the search box above to begin.')).toBeInTheDocument();
  });

  it('titles results with the query and renders the result tabs', () => {
    const { container } = renderSearch('/search?q=linux');
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(screen.getByRole('heading', { name: /Results for/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'People' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Tags' })).toBeInTheDocument();
  });
});
