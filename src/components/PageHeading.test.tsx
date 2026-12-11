import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Section } from '@carbon/react';
import PageHeading from './PageHeading';
import styles from './PageHeading.module.css';

/** PageHeading applies the title typography itself and always renders one h1. */
describe('PageHeading', () => {
  it('renders exactly one h1 with the Carbon title typography class', () => {
    render(<PageHeading>Explore</PageHeading>);
    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Explore');
    expect(headings[0]).toHaveClass(styles.heading);
  });

  it('stays an h1 inside a Carbon Section, which would demote a Heading to h2', () => {
    render(
      <Section>
        <PageHeading>Explore</PageHeading>
      </Section>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Explore' })).toBeInTheDocument();
  });

  it('forwards page-specific classes alongside the typography class', () => {
    render(<PageHeading className="custom">Feed</PageHeading>);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveClass(styles.heading);
    expect(h1).toHaveClass('custom');
  });
});
