import { beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { SettingsProvider, useSettings } from './SettingsContext';

const wrapper = ({ children }: { children: ReactNode }) => (
  <SettingsProvider>{children}</SettingsProvider>
);

beforeEach(() => localStorage.clear());

describe('SettingsContext requireAltText', () => {
  it('defaults to off', () => {
    const { result } = renderHook(() => useSettings(), { wrapper });
    expect(result.current.settings.requireAltText).toBe(false);
  });

  it('defaults to off for settings saved before the option existed', () => {
    localStorage.setItem('masto_settings', JSON.stringify({ theme: 'dark' }));
    const { result } = renderHook(() => useSettings(), { wrapper });
    expect(result.current.settings.theme).toBe('dark');
    expect(result.current.settings.requireAltText).toBe(false);
  });

  it('ignores a non-boolean saved value', () => {
    localStorage.setItem('masto_settings', JSON.stringify({ requireAltText: 'yes' }));
    const { result } = renderHook(() => useSettings(), { wrapper });
    expect(result.current.settings.requireAltText).toBe(false);
  });

  it('persists the toggle', () => {
    const { result } = renderHook(() => useSettings(), { wrapper });
    act(() => result.current.updateSettings({ requireAltText: true }));
    expect(result.current.settings.requireAltText).toBe(true);
    expect(JSON.parse(localStorage.getItem('masto_settings') ?? '{}').requireAltText).toBe(true);
  });
});
