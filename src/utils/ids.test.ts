import { describe, expect, it } from 'vitest';
import { compareIds } from './ids';

describe('compareIds', () => {
  it('orders numeric ids of different lengths by value', () => {
    expect(compareIds('99', '100')).toBeLessThan(0);
    expect(compareIds('100', '99')).toBeGreaterThan(0);
  });

  it('orders same-length ids as strings', () => {
    expect(compareIds('110000000000000002', '110000000000000001')).toBeGreaterThan(0);
    expect(compareIds('AbC', 'AbC')).toBe(0);
  });
});
