import { expect } from 'vitest';
import { waitFor } from '@testing-library/react';

/**
 * Modal footer assertions: actions in DOM order (secondary first; CSS only
 * reverses them visually), and focus on 'primary', 'secondary' or 'none' (the
 * test checks focus itself). expectPassiveModal covers modals with no footer.
 */

export type FocusTarget = 'primary' | 'secondary' | 'none';

const footerLabels = (footer: Element) =>
  Array.from(footer.querySelectorAll('button')).map((b) => b.textContent);

/** Footers of open modals; Carbon keeps closed modals mounted but hidden. */
const visibleFooters = () =>
  Array.from(document.body.querySelectorAll('.cds--modal-footer')).filter((footer) =>
    footer.closest('.cds--modal')?.classList.contains('is-visible'),
  );

/** Passive modals render no footer; focus lands on the close (X) button. */
export async function expectPassiveModal(): Promise<void> {
  expect(visibleFooters(), 'passive modal renders no footer').toHaveLength(0);
  await waitFor(() => {
    expect(document.activeElement?.className, 'focus lands on the modal close button').toContain(
      'cds--modal-close',
    );
  });
}

export async function expectModalFooterActions(opts: {
  primary: string;
  secondary?: string;
  focus?: FocusTarget;
}): Promise<void> {
  const focus = opts.focus ?? 'primary';

  // Stack-safe: when several modals are open at once (a confirm dialog over
  // a passive parent), match the footer whose actions are the expected ones
  // instead of relying on DOM position.
  const expected = opts.secondary ? [opts.secondary, opts.primary] : [opts.primary];
  await waitFor(() => {
    expect(
      visibleFooters().map(footerLabels),
      `a modal footer with actions ${JSON.stringify(expected)} in Carbon canonical DOM order`,
    ).toContainEqual(expected);
  });

  if (focus === 'none') return;

  const wantLabel = focus === 'secondary' ? opts.secondary : opts.primary;
  await waitFor(() => {
    expect(document.activeElement?.textContent, `focus lands on ${wantLabel}`).toBe(wantLabel);
  });
}
