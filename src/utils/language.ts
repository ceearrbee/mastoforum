import type { mastodon } from 'masto';

/** Codes offered in the composer; any other code a post already has is added on demand. */
const COMMON_LANGUAGE_CODES = [
  'ar', 'bn', 'ca', 'cs', 'da', 'de', 'el', 'en', 'eo', 'es', 'fa', 'fi', 'fr', 'he', 'hi', 'hu',
  'id', 'it', 'ja', 'ko', 'nb', 'nl', 'pl', 'pt', 'ro', 'ru', 'sv', 'th', 'tr', 'uk', 'vi', 'zh',
];

export interface LanguageOption {
  code: string;
  name: string;
}

/** English name of a language code, or the code itself when the browser does not know it. */
export function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** The two or three letter primary subtag of a tag such as `en-US`, `pt_BR` or `fil`, lower-cased; undefined otherwise. */
export function normalizeLanguage(tag: string | null | undefined): string | undefined {
  const match = /^([a-z]{2,3})(?:[-_]|$)/i.exec(tag?.trim() ?? '');
  return match ? match[1].toLowerCase() : undefined;
}

/** Language new posts start with: the server preference, else the first usable browser language. */
export function defaultLanguage(
  serverPreference: string | null | undefined,
  browser: readonly string[],
): string | undefined {
  return normalizeLanguage(serverPreference) ?? browser.map(normalizeLanguage).find(Boolean);
}

export function browserLanguages(): readonly string[] {
  if (typeof navigator === 'undefined') return [];
  return navigator.languages?.length ? navigator.languages : [navigator.language];
}

/** Composer choices sorted by name; `current` is kept in the list even when it is not a common code. */
export function languageOptions(current?: string): LanguageOption[] {
  const codes = new Set(COMMON_LANGUAGE_CODES);
  if (current) codes.add(current);
  return [...codes]
    .map((code) => ({ code, name: languageName(code) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** A value safe for the HTML `lang` attribute, or undefined when the server sent none or junk. */
export function langAttribute(language: string | null | undefined): string | undefined {
  return language && /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(language) ? language : undefined;
}

/**
 * Whether a post gets a Translate button. Needs server support, a known post
 * language that differs from the reader's, and a visibility the server will translate.
 */
export function canTranslate(
  status: Pick<mastodon.v1.Status, 'language' | 'visibility' | 'content'>,
  userLanguage: string | undefined,
  serverEnabled: boolean,
): boolean {
  if (!serverEnabled || !userLanguage || !status.content.trim()) return false;
  if (status.visibility !== 'public' && status.visibility !== 'unlisted') return false;
  const postLanguage = normalizeLanguage(status.language);
  return postLanguage !== undefined && postLanguage !== normalizeLanguage(userLanguage);
}
