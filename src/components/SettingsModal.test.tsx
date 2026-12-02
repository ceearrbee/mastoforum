import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SettingsModal from './SettingsModal';
import { SettingsProvider } from '../context/SettingsContext';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ client: undefined, credentials: null }),
}));

beforeEach(() => {
  localStorage.clear();
  // jsdom has no matchMedia; Carbon Tabs read it on mount.
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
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
