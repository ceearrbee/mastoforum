import { describe, expect, it } from 'vitest';
import { accessOf, isReadRefused, signInTo } from './access';

describe('accessOf', () => {
  it('is member whenever there are credentials', () => {
    expect(accessOf(true, null)).toBe('member');
    expect(accessOf(true, 'https://a.example')).toBe('member');
  });

  it('is guest with a chosen instance and no credentials', () => {
    expect(accessOf(false, 'https://a.example')).toBe('guest');
  });

  it('is none with neither', () => {
    expect(accessOf(false, null)).toBe('none');
  });
});

describe('isReadRefused', () => {
  it.each([401, 403, 422])('treats HTTP %i as a refused read', (statusCode) => {
    expect(isReadRefused({ statusCode })).toBe(true);
    expect(isReadRefused({ status: statusCode })).toBe(true);
  });

  it.each([404, 429, 500])('does not treat HTTP %i as a refusal', (statusCode) => {
    expect(isReadRefused({ statusCode })).toBe(false);
  });

  it('ignores errors without an HTTP status', () => {
    expect(isReadRefused(new Error('network down'))).toBe(false);
    expect(isReadRefused(null)).toBe(false);
  });
});

describe('signInTo', () => {
  it('words the prompt for an action', () => {
    expect(signInTo('reply')).toBe('Sign in to reply');
  });
});
