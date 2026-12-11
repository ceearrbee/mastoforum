import { expect } from 'vitest';
import { waitFor } from '@testing-library/react';

/**
 * SidePanel assertions: an open panel is an <aside> with `cds--side-panel--open`,
 * never a dialog. Suites stub matchMedia for reduced motion so Carbon treats
 * the entry animation, which gates focus, as complete in jsdom.
 */

const openPanels = () => document.body.querySelectorAll('.cds--side-panel--open');

/** jsdom matchMedia stub: only the reduced-motion query matches. */
export function stubReducedMotion() {
  window.matchMedia = ((query: string) => ({
    matches: query.includes('prefers-reduced-motion'),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

export async function expectSidePanelActions(opts: { primary: string; secondary?: string }): Promise<void> {
  const expected = opts.secondary ? [opts.secondary, opts.primary] : [opts.primary];
  await waitFor(() => {
    const panels = Array.from(openPanels());
    expect(
      panels.map((p) =>
        Array.from(p.querySelectorAll('.cds--side-panel__actions-container button')).map(
          (b) => b.textContent,
        ),
      ),
      `a side panel with actions ${JSON.stringify(expected)} in Carbon canonical DOM order`,
    ).toContainEqual(expected);
  });
}

/** Focus must be inside the open panel shortly after open. */
export async function expectFocusInsidePanel(): Promise<HTMLElement> {
  return waitFor(() => {
    const panel = openPanels()[0];
    expect(panel, 'a side panel is open').not.toBeNull();
    expect(panel!.contains(document.activeElement), 'focus is inside the panel').toBe(true);
    return document.activeElement as HTMLElement;
  });
}

/** Escape closes the panel without trapping: onRequestClose fires. */
export function expectEscapeCloses(onClose: () => void): void {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
  window.dispatchEvent(event);
  expect(onClose).toHaveBeenCalled();
}
