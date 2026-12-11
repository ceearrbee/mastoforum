import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import styles from './AppShell.module.css';

/**
 * The Carbon UIShell variant of AppShell, with VITE_CARBON_UISHELL stubbed on.
 * AppShell.test.tsx covers the classic shell with the flag off.
 */

// Each test re-imports the whole module graph after vi.resetModules(), which
// can exceed the default 5s timeout under full-suite load.
vi.setConfig({ testTimeout: 10_000 });

vi.mock('../hooks/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/api')>();
  return {
    ...actual,
    useCurrentUser: () => ({ data: { id: 'me' } }),
    useNotificationCount: () => ({ data: 0 }),
    useUnreadConversationCount: () => ({ data: 0 }),
    useTagSearch: () => ({ data: [] }),
    useFollowRequestCount: () => ({ data: 0 }),
  };
});

const credentials = { url: 'https://home.example', token: 't' };
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ client: {} as never, credentials, accounts: [], logout: vi.fn(), switchAccount: vi.fn() }),
}));

/** Stubs matchMedia for a desktop (min-width queries match) or phone viewport. */
function mockViewport(desktop: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: desktop && query.includes('min-width'),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

async function renderShell(settings: Record<string, unknown> = {}) {
  localStorage.setItem('masto_settings', JSON.stringify(settings));
  // Both modules must come from the same post-reset module graph, or the
  // SettingsContext instances diverge.
  const [{ default: AppShell }, { SettingsProvider }] = await Promise.all([
    import('./AppShell'),
    import('../context/SettingsContext'),
  ]);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/home']}>
        <SettingsProvider>
          <Routes>
            <Route path="*" element={<AppShell />} />
          </Routes>
        </SettingsProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AppShell (Carbon UIShell variant)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubEnv('VITE_CARBON_UISHELL', '1');
    vi.resetModules();
  });

  it('renders Carbon chrome: header, menu toggle, side nav, content, skip link', async () => {
    // The setup stub matches no query; report a desktop viewport so the
    // persistent rail starts expanded.
    mockViewport(true);
    await renderShell();
    expect(document.querySelector('header.cds--header')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Close navigation' })).toBeTruthy();
    const nav = document.querySelector('nav.cds--side-nav');
    expect(nav).not.toBeNull();
    expect(nav).toHaveClass('cds--side-nav--expanded');
    expect(document.querySelector('main#main.cds--content')).not.toBeNull();
    expect(document.querySelector('.cds--skip-to-content')).toBeTruthy();
    // Same toggle semantics as the classic shell.
    const toggle = screen.getByRole('button', { name: 'Close navigation' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveAttribute('aria-controls', 'primary-nav');
    expect(nav).toHaveAttribute('id', 'primary-nav');
    // The persistent expanded rail offsets the content.
    const main = document.querySelector('main#main') as HTMLElement;
    expect(main).toHaveClass(styles.uiMainShifted);
  });

  it('offsets the footer by the rail width while the persistent rail is open', async () => {
    mockViewport(true);
    await renderShell();
    const footer = screen.getByRole('contentinfo');
    expect(footer.parentElement).toHaveClass(styles.uiFooterShifted);

    fireEvent.click(screen.getByRole('button', { name: 'Close navigation' }));
    await waitFor(() => expect(footer.parentElement).not.toHaveClass(styles.uiFooterShifted));
  });

  it('renders the header dialogs outside the Carbon header stacking context', async () => {
    mockViewport(true);
    await renderShell();
    fireEvent.click(screen.getByRole('button', { name: /new topic/i }));
    // Add account is always mounted, so a modal exists even before New topic opens.
    await waitFor(() => expect(document.querySelectorAll('.cds--modal').length).toBeGreaterThan(1));
    const header = document.querySelector('header.cds--header') as HTMLElement;
    expect(header.querySelector('.cds--modal, .cds--side-panel')).toBeNull();
  });

  it('collapses the persistent desktop rail via the menu toggle', async () => {
    mockViewport(true);
    await renderShell();
    const toggle = screen.getByRole('button', { name: 'Close navigation' });
    const nav = document.querySelector('nav.cds--side-nav') as HTMLElement;
    // Without isCollapsible Carbon hides the toggle at >= 66rem, leaving the
    // desktop rail unclosable.
    expect(toggle).not.toHaveClass('cds--header__menu-toggle__hidden');
    fireEvent.click(toggle);
    await waitFor(() => expect(nav).toHaveClass('cds--side-nav--collapsed'));
    expect(nav).not.toHaveClass('cds--side-nav--expanded');
    const main = document.querySelector('main#main') as HTMLElement;
    expect(main).not.toHaveClass(styles.uiMainShifted);
  });

  it('keeps the drawer keyboard contract: focus inside on open, Escape closes with focus return', async () => {
    mockViewport(false); // phone: overlay drawer
    await renderShell();
    const toggle = screen.getByRole('button', { name: 'Open navigation' });
    fireEvent.click(toggle);
    const nav = document.querySelector('nav.cds--side-nav') as HTMLElement;
    await waitFor(() => expect(nav).toHaveClass('cds--side-nav--expanded'));
    await waitFor(() => expect(nav.contains(document.activeElement)).toBe(true));

    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(nav).not.toHaveClass('cds--side-nav--expanded'));
    expect(document.activeElement).toBe(toggle);
  });

  it('closes the drawer via the overlay', async () => {
    mockViewport(false);
    await renderShell();
    const toggle = screen.getByRole('button', { name: 'Open navigation' });
    fireEvent.click(toggle);
    const overlay = document.querySelector('.cds--side-nav__overlay') as HTMLElement;
    expect(overlay).toBeTruthy();
    fireEvent.click(overlay);
    const nav = document.querySelector('nav.cds--side-nav') as HTMLElement;
    await waitFor(() => expect(nav).not.toHaveClass('cds--side-nav--expanded'));
    expect(document.activeElement).toBe(toggle);
  });

  it('pinned nav (keepNavOpen) stays expanded and non-overlay on a phone viewport', async () => {
    mockViewport(false);
    await renderShell({ keepNavOpen: true });
    const nav = document.querySelector('nav.cds--side-nav') as HTMLElement;
    expect(nav).toHaveClass('cds--side-nav--expanded');
    expect(document.querySelector('.cds--side-nav__overlay-active')).toBeNull();
  });

  it('recomputes the rail mode when the viewport crosses the breakpoint with the drawer open', async () => {
    // React skips a same-value setNavOpen, so a drawer-open phone resized to
    // desktop must still recompute the rail mode from the breakpoint listener.
    const changeListeners: Array<(e: { matches: boolean }) => void> = [];
    let desktop = false; // start on a phone; flipped below
    window.matchMedia = ((query: string) => ({
      matches: desktop,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: (_: string, fn: (e: { matches: boolean }) => void) => {
        changeListeners.push(fn);
      },
      removeEventListener: (_: string, fn: (e: { matches: boolean }) => void) => {
        const i = changeListeners.indexOf(fn);
        if (i >= 0) changeListeners.splice(i, 1);
      },
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    await renderShell();
    const toggle = screen.getByRole('button', { name: 'Open navigation' });
    fireEvent.click(toggle);
    const nav = document.querySelector('nav.cds--side-nav') as HTMLElement;
    await waitFor(() => expect(nav).toHaveClass('cds--side-nav--expanded'));
    const main = document.querySelector('main#main') as HTMLElement;
    expect(main).not.toHaveClass(styles.uiMainShifted);

    // Cross to desktop with the drawer open: navOpen keeps its value, but the
    // rail must become persistent.
    await act(async () => {
      desktop = true;
      for (const fn of [...changeListeners]) fn({ matches: true });
    });
    await waitFor(() => expect(main).toHaveClass(styles.uiMainShifted));
    expect(nav).toHaveClass('cds--side-nav--expanded');

    // The first rail click after the crossing must not close the nav.
    fireEvent.click(screen.getAllByRole('link', { name: 'Feed' })[0]);
    await waitFor(() =>
      expect(nav).toHaveClass('cds--side-nav--expanded'),
    );
    expect(nav).not.toHaveAttribute('inert');
  });

  it('leaves the nav open when navigating from a rail link (persistent rail)', async () => {
    mockViewport(true);
    await renderShell();
    const link = screen.getAllByRole('link', { name: 'Feed' })[0];
    fireEvent.click(link);
    const nav = document.querySelector('nav.cds--side-nav') as HTMLElement;
    // Navigating must not inert the persistent rail.
    expect(nav).not.toHaveAttribute('inert');
  });
});
