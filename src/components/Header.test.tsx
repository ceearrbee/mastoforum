import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SettingsProvider } from '../context/SettingsContext';
import Header from './Header';
import { stubReducedMotion } from '../test/sidePanel';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    credentials: { url: 'https://home.example', token: 't' },
    client: {},
    accounts: [],
  }),
}));

// The counts come from shared hooks; pin them directly so tests don't
// depend on the polling/marker machinery behind them.
const counts = vi.hoisted(() => ({
  notifications: undefined as number | undefined,
  messages: undefined as number | undefined,
}));

vi.mock('../hooks/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useNotificationCount: () => ({ data: counts.notifications }),
  useUnreadConversationCount: () => ({ data: counts.messages }),
}));

function renderHeader() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <SettingsProvider>
        <MemoryRouter>
          <Header />
        </MemoryRouter>
      </SettingsProvider>
    </QueryClientProvider>,
  );
}

describe('Header unread badges', () => {
  it.each([
    ['Messages', 3],
    ['Notifications', 5],
  ])('badges the %s link with its unread count', (name, count) => {
    counts.notifications = 5;
    counts.messages = 3;
    renderHeader();

    const link = screen.getByRole('link', { name: `${name}, ${count} unread` });
    expect(within(link).getByText(String(count))).toBeInTheDocument();
    expect(link.querySelector('.cds--badge-indicator--count')).not.toBeNull();
  });

  it('hides the badges when nothing is unread', () => {
    counts.notifications = 0;
    counts.messages = 0;
    const { container } = renderHeader();

    expect(screen.getByRole('link', { name: 'Messages' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Notifications' })).toBeInTheDocument();
    expect(container.querySelector('.cds--badge-indicator')).toBeNull();
  });
});

describe('Header settings panel', () => {
  it('returns focus to the account menu when the signed-in settings panel closes', async () => {
    counts.notifications = 0;
    counts.messages = 0;
    // The SidePanel gates focus on an animation jsdom never finishes.
    stubReducedMotion();
    renderHeader();

    const trigger = screen.getByRole('button', { name: 'Account menu' });
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByText('Settings', { selector: '[role="menuitem"] *' }));
    await waitFor(() => expect(document.body.querySelector('.cds--side-panel--open')).not.toBeNull());
    // Drop focus from the trigger so the final assertion shows the panel put it back.
    (document.activeElement as HTMLElement).blur();
    expect(trigger).not.toHaveFocus();

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });
});
