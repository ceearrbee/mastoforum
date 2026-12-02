import { describe, expect, it } from 'vitest';
import type { mastodon } from 'masto';
import {
  canTranslate,
  defaultLanguage,
  langAttribute,
  languageName,
  languageOptions,
  normalizeLanguage,
} from './language';

describe('normalizeLanguage', () => {
  it('keeps the primary subtag of a tag, lower-cased', () => {
    expect(normalizeLanguage('en-US')).toBe('en');
    expect(normalizeLanguage('PT_br')).toBe('pt');
    expect(normalizeLanguage('de')).toBe('de');
  });

  it('accepts three-letter ISO 639-3 codes', () => {
    expect(normalizeLanguage('fil')).toBe('fil');
    expect(normalizeLanguage('AST')).toBe('ast');
    expect(normalizeLanguage('ckb-IQ')).toBe('ckb');
  });

  it('rejects empty, missing and malformed values', () => {
    expect(normalizeLanguage('')).toBeUndefined();
    expect(normalizeLanguage(null)).toBeUndefined();
    expect(normalizeLanguage('1x')).toBeUndefined();
    expect(normalizeLanguage('e')).toBeUndefined();
    expect(normalizeLanguage('engl')).toBeUndefined();
  });
});

describe('defaultLanguage', () => {
  it('prefers the server preference over the browser', () => {
    expect(defaultLanguage('fr', ['en-US'])).toBe('fr');
  });

  it('falls back to the first usable browser language when the preference is unset', () => {
    expect(defaultLanguage(null, ['en-GB', 'de'])).toBe('en');
    expect(defaultLanguage('', ['1x', 'es-MX'])).toBe('es');
    expect(defaultLanguage('', ['fil', 'es-MX'])).toBe('fil');
  });

  it('is undefined when nothing usable is known', () => {
    expect(defaultLanguage(undefined, [])).toBeUndefined();
    expect(defaultLanguage(undefined, ['1x'])).toBeUndefined();
  });
});

describe('langAttribute', () => {
  it('passes language tags and drops junk', () => {
    expect(langAttribute('en')).toBe('en');
    expect(langAttribute('zh-CN')).toBe('zh-CN');
    expect(langAttribute('"><script>')).toBeUndefined();
    expect(langAttribute(null)).toBeUndefined();
    expect(langAttribute('')).toBeUndefined();
  });
});

describe('languageOptions', () => {
  it('is sorted by name and includes a code that is not in the common list', () => {
    const options = languageOptions('zh-CN');
    expect(options.map((o) => o.name)).toEqual([...options.map((o) => o.name)].sort((a, b) => a.localeCompare(b)));
    expect(options.some((o) => o.code === 'zh-CN')).toBe(true);
    expect(options.some((o) => o.code === 'en' && o.name === 'English')).toBe(true);
  });
});

describe('three-letter codes', () => {
  it('get a readable name and a place in the composer list', () => {
    expect(languageName('fil')).toBe('Filipino');
    const options = languageOptions('fil');
    expect(options.find((o) => o.code === 'fil')?.name).toBe('Filipino');
  });
});

describe('canTranslate', () => {
  const post = (extra: Partial<mastodon.v1.Status> = {}) =>
    ({ language: 'de', visibility: 'public', content: '<p>Hallo</p>', ...extra }) as mastodon.v1.Status;

  it('offers translation for a public post in another language on a server that supports it', () => {
    expect(canTranslate(post(), 'en', true)).toBe(true);
    expect(canTranslate(post({ visibility: 'unlisted' }), 'en', true)).toBe(true);
  });

  it('treats a three-letter post language as known', () => {
    expect(canTranslate(post({ language: 'fil' }), 'en', true)).toBe(true);
    expect(canTranslate(post({ language: 'fil' }), 'fil', true)).toBe(false);
  });

  it('is off when the server has no translation', () => {
    expect(canTranslate(post(), 'en', false)).toBe(false);
  });

  it('is off when the post is in the reader language, including regional variants', () => {
    expect(canTranslate(post({ language: 'en' }), 'en', true)).toBe(false);
    expect(canTranslate(post({ language: 'en-GB' }), 'en', true)).toBe(false);
  });

  it('is off when either language is unknown', () => {
    expect(canTranslate(post({ language: null }), 'en', true)).toBe(false);
    expect(canTranslate(post(), undefined, true)).toBe(false);
  });

  it('is off for posts the server will not translate or that are empty', () => {
    expect(canTranslate(post({ visibility: 'private' }), 'en', true)).toBe(false);
    expect(canTranslate(post({ visibility: 'direct' }), 'en', true)).toBe(false);
    expect(canTranslate(post({ content: ' ' }), 'en', true)).toBe(false);
  });
});
