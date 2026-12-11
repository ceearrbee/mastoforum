import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import FiltersPanel from './FiltersPanel';
import PollComposer from './PollComposer';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ client: undefined, credentials: null }),
}));

const cases: [string, string, string, ReactElement][] = [
  [
    'FiltersPanel',
    'About filters',
    'Whole-word matching',
    <QueryClientProvider client={new QueryClient()}>
      <FiltersPanel />
    </QueryClientProvider>,
  ],
  [
    'PollComposer',
    'About polls',
    'closes automatically',
    <PollComposer
      value={{ options: ['Yes', 'No'], expiresIn: 86400, multiple: false, hideTotals: false }}
      onChange={vi.fn()}
    />,
  ],
];

describe.each(cases)('%s help toggletip', (_name, label, text, ui) => {
  // Carbon's open-state class is the only visibility signal jsdom sees
  // (PopoverContent is always in the DOM and jsdom computes no layout).
  const isOpen = (container: HTMLElement) =>
    container.querySelector('.cds--toggletip--open') !== null;

  it('opens on click and links its content to the trigger', () => {
    const { container } = render(ui);
    const trigger = screen.getByRole('button', { name: label });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    // The trigger must be a visible icon button, not an empty hit target.
    expect(trigger.querySelector('svg')).not.toBeNull();

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(isOpen(container)).toBe(true);

    const contentId = trigger.getAttribute('aria-controls');
    expect(contentId).toBeTruthy();
    const content = container.querySelector(`#${CSS.escape(contentId!)}`);
    expect(content).not.toBeNull();
    expect(content!.textContent).toContain(text);
  });

  it.each([
    ['Escape', (trigger: HTMLElement) => fireEvent.keyDown(trigger, { key: 'Escape' })],
    ['an outside pointer down', () => fireEvent.pointerDown(document.body)],
  ])('closes on %s', (_how, close) => {
    const { container } = render(ui);
    const trigger = screen.getByRole('button', { name: label });
    fireEvent.click(trigger);
    expect(isOpen(container)).toBe(true);

    close(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(isOpen(container)).toBe(false);
  });
});
