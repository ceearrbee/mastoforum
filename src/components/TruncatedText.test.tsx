import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import TruncatedText from './TruncatedText';

describe('TruncatedText', () => {
  const long = 'averyveryverylonghandle@some-extremely-long-instance.example';

  it('keeps the full text in the a11y tree, since truncation is visual only', () => {
    render(<TruncatedText title={long}>{long}</TruncatedText>);
    expect(screen.getByText(long)).toBeInTheDocument();
  });

  it('marks the element visually truncated and exposes the full text on hover', () => {
    render(<TruncatedText title={long}>{long}</TruncatedText>);
    const el = screen.getByText(long);
    expect(el.className).toMatch(/truncated/);
    expect(el).toHaveAttribute('title', long);
  });

  it('sets the hover title even when the children are not a string', () => {
    render(
      <TruncatedText title="Ada Lovelace">
        <b>Ada</b> Lovelace
      </TruncatedText>,
    );
    expect(screen.getByTitle('Ada Lovelace')).toBeInTheDocument();
  });

  it('composes with a host className', () => {
    render(
      <TruncatedText className="hostClass" title={long}>
        {long}
      </TruncatedText>,
    );
    const el = screen.getByText(long);
    expect(el.classList.contains('hostClass')).toBe(true);
    expect(el.className).toMatch(/truncated/);
  });
});
