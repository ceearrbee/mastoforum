import { beforeEach, describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SettingsModal from './SettingsModal';
import { expectEscapeCloses, expectFocusInsidePanel, expectSidePanelActions, stubReducedMotion } from '../test/sidePanel';
import { SettingsProvider } from '../context/SettingsContext';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ client: undefined, credentials: null }),
}));

beforeEach(() => {
  localStorage.clear();
  // The SidePanel gates focus on its entry animation, which reduced motion skips.
  stubReducedMotion();
});

describe('SettingsModal require alt text', () => {
  it('shows the toggle off by default and saves it when switched on', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SettingsProvider>
          <SettingsModal open onClose={() => {}} />
        </SettingsProvider>
      </QueryClientProvider>,
    );
    const toggle = screen.getByRole('switch', { name: 'Require alt text before posting' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(JSON.parse(localStorage.getItem('masto_settings') ?? '{}').requireAltText).toBe(true);
  });
});

describe('SettingsModal footer contract', () => {
  it('opens with focus inside the panel and a Done action', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SettingsProvider>
          <SettingsModal open onClose={() => {}} />
        </SettingsProvider>
      </QueryClientProvider>,
    );
    await expectSidePanelActions({ primary: 'Done' });
    await expectFocusInsidePanel();
  });

  it('focuses the Done button on open', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SettingsProvider>
          <SettingsModal open onClose={() => {}} />
        </SettingsProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByRole('button', { name: 'Done' })).toHaveFocus());
  });
});

describe('SettingsModal theme picker', () => {
  const renderSettings = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SettingsProvider>
          <SettingsModal open onClose={() => {}} />
        </SettingsProvider>
      </QueryClientProvider>,
    );

  it.each([
    ['System default', 'auto'],
    ['Light', 'light'],
    ['Dark', 'dark'],
    ['High contrast (light)', 'hc-light'],
    ['High contrast (dark)', 'hc-dark'],
  ])('picks the %s tile and persists %s', (name, theme) => {
    // Start on another theme so every row needs the click to pass.
    localStorage.setItem('masto_settings', JSON.stringify({ theme: theme === 'auto' ? 'dark' : 'auto' }));
    renderSettings();
    fireEvent.click(screen.getByRole('radio', { name }));
    expect(screen.getByRole('radio', { name })).toBeChecked();
    expect(JSON.parse(localStorage.getItem('masto_settings') ?? '{}').theme).toBe(theme);
  });

  it('announces the picker as a named radio group with every theme reachable', () => {
    renderSettings();
    const group = screen.getByRole('group', { name: 'Theme' });
    expect(group).toBeInTheDocument();
    const names = [
      'System default',
      'Light',
      'Dark',
      'High contrast (light)',
      'High contrast (dark)',
    ];
    for (const name of names) {
      expect(screen.getByRole('radio', { name })).toBeInTheDocument();
    }
    // A shared `name` makes the five radios one native group.
    for (const radio of within(group).queryAllByRole('radio')) {
      expect(radio).toHaveAttribute('name', 'theme');
    }
    expect(within(group).queryAllByRole('radio')).toHaveLength(names.length);
  });

  it('selects the focused tile with Space, the Carbon RadioTile keyboard contract', () => {
    renderSettings();
    const dark = screen.getByRole('radio', { name: 'Dark' });
    dark.focus();
    fireEvent.keyDown(dark, { key: ' ' });
    expect(JSON.parse(localStorage.getItem('masto_settings') ?? '{}').theme).toBe('dark');
    // jsdom has no arrow-key radio navigation, so assert group membership.
    expect(dark).toHaveAttribute('name', 'theme');
  });
});

describe('SettingsModal side panel', () => {
  it('opens as a side panel with a Done action, not a dialog', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SettingsProvider>
          <SettingsModal open onClose={() => {}} />
        </SettingsProvider>
      </QueryClientProvider>,
    );
    await expectSidePanelActions({ primary: 'Done' });
    const panel = document.body.querySelector('.cds--side-panel--open');
    expect(panel).not.toBeNull();
    expect(panel).toHaveAccessibleName('Preferences');
    expect(document.body.querySelector('.cds--modal.is-visible')).toBeNull();
  });

  it('moves focus into the panel on open', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SettingsProvider>
          <SettingsModal open onClose={() => {}} />
        </SettingsProvider>
      </QueryClientProvider>,
    );
    await expectFocusInsidePanel();
  });

  it('closes on Escape and returns focus to the launcher', async () => {
    const onClose = vi.fn();
    const launcher = document.createElement('button');
    launcher.textContent = 'Settings';
    document.body.appendChild(launcher);
    const launcherRef = { current: launcher };
    const view = render(
      <QueryClientProvider client={new QueryClient()}>
        <SettingsProvider>
          <SettingsModal open onClose={onClose} launcherRef={launcherRef} />
        </SettingsProvider>
      </QueryClientProvider>,
    );
    await expectFocusInsidePanel();
    expectEscapeCloses(onClose);

    // Carbon returns focus to the launcher once the panel closes for real.
    view.rerender(
      <QueryClientProvider client={new QueryClient()}>
        <SettingsProvider>
          <SettingsModal open={false} onClose={onClose} launcherRef={launcherRef} />
        </SettingsProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(document.activeElement).toBe(launcher));
    launcher.remove();
  });

  it('closes only the newest panel when panels are stacked', async () => {
    const onCloseFirst = vi.fn();
    const onCloseSecond = vi.fn();
    const tree = (secondOpen: boolean) => (
      <QueryClientProvider client={new QueryClient()}>
        <SettingsProvider>
          <SettingsModal open onClose={onCloseFirst} />
          <SettingsModal open={secondOpen} onClose={onCloseSecond} />
        </SettingsProvider>
      </QueryClientProvider>
    );
    const view = render(tree(true));
    // Carbon's focus trap targets the document-wide first element, so focus is
    // unreliable with two panels; check only that both are open.
    await waitFor(() => expect(document.body.querySelectorAll('.cds--side-panel--open')).toHaveLength(2));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCloseSecond).toHaveBeenCalledTimes(1);
    expect(onCloseFirst).not.toHaveBeenCalled();
    // The app responds to onRequestClose by closing the top panel; only then
    // may Escape reach the one beneath it.
    view.rerender(tree(false));
    await waitFor(() => expect(document.body.querySelectorAll('.cds--side-panel--open')).toHaveLength(1));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCloseFirst).toHaveBeenCalledTimes(1);
  });
});
