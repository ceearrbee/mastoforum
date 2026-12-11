import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import SkeletonList from './Skeleton';

// Motion and theming come from Carbon's skeleton CSS and are checked in
// e2e/motion.spec.ts; jsdom cannot evaluate animations or media queries.

describe('SkeletonList', () => {
  it('renders one skeleton row per requested row', () => {
    const { container } = render(<SkeletonList rows={3} />);
    expect(container.querySelectorAll('.cds--skeleton__placeholder')).toHaveLength(3);
    // Three text lines per row: two body lines and one meta line.
    expect(container.querySelectorAll('.cds--skeleton__text')).toHaveLength(9);
  });

  it('renders 5 rows by default', () => {
    const { container } = render(<SkeletonList />);
    expect(container.querySelectorAll('.cds--skeleton__placeholder')).toHaveLength(5);
  });

  it('mirrors the list-row layout: avatar + 2 body lines + 1 meta line', () => {
    const { container } = render(<SkeletonList rows={1} />);
    // Carbon sets line width through an inline style; counting elements alone
    // would miss a width change.
    const widths = Array.from(
      container.querySelectorAll('.cds--skeleton__text'),
    ).map((el) => (el as HTMLElement).style.width);
    expect(widths).toEqual(['65%', '40%', '3.75rem']);
  });

  it('hides the placeholder rows from assistive technology', () => {
    const { container } = render(<SkeletonList rows={2} />);
    const rows = container.querySelector('.cds--skeleton__placeholder')!.closest('[aria-hidden]');
    expect(rows).toHaveAttribute('aria-hidden', 'true');
  });

  it('announces a visually hidden Loading status', () => {
    render(<SkeletonList rows={2} />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Loading');
    expect(status).toHaveClass('cds--visually-hidden');
    expect(status.closest('[aria-hidden="true"]')).toBeNull();
  });
});
