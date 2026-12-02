import type { mastodon } from 'masto';
import { stripHtml, truncate } from './sanitize';
import { TOPIC_PREVIEW_CHARS } from '../config';

/** Fallback title for a topic with no spoiler text and empty/strippable content. */
export const UNTITLED_TOPIC = 'Untitled topic';

/** Preview lengths, centralized so list/quote previews stay consistent. */
export const MESSAGE_PREVIEW_CHARS = 120;
export const NOTIFICATION_PREVIEW_CHARS = 120;
export const QUOTE_PREVIEW_CHARS = 80;
export const ACCOUNT_BIO_PREVIEW_CHARS = 120;

/** A boost wraps the original status; the original is what we display everywhere. */
export function displayStatus(post: mastodon.v1.Status): mastodon.v1.Status {
  return post.reblog ?? post;
}

/** The booster's account when `post` is a reblog, else null (for attribution). */
export function boosterOf(post: mastodon.v1.Status): mastodon.v1.Account | null {
  return post.reblog ? post.account : null;
}

/** An account's display name, falling back to its username. */
export function displayNameOf(
  account: Pick<mastodon.v1.Account, 'displayName' | 'username'>,
): string {
  return account.displayName || account.username;
}

/** The post's public page on its home server; null unless it is an http(s) URL. */
export function originLink(
  status: Pick<mastodon.v1.Status, 'url' | 'uri'>,
): { href: string; host: string } | null {
  try {
    const url = new URL(status.url ?? status.uri);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return { href: url.href, host: url.host };
  } catch {
    return null;
  }
}

/** Cut `text` to `max` chars at the last word boundary, adding an ellipsis. */
export function truncateAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max + 1);
  const space = cut.lastIndexOf(' ');
  // A single long word (a URL) has no boundary worth keeping; cut it hard.
  return space > max / 2 ? `${cut.slice(0, space).trimEnd()}…` : truncate(text, max);
}

/** A topic's title: spoiler text, else the first non-empty line, else a fixed fallback. */
export function statusTitle(status: mastodon.v1.Status): string {
  if (status.spoilerText) return status.spoilerText;
  const firstLine = stripHtml(status.content)
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean);
  return firstLine ? truncateAtWord(firstLine, TOPIC_PREVIEW_CHARS) : UNTITLED_TOPIC;
}

/** Plain-text, truncated preview of an HTML snippet (a status body or an account bio). */
export function previewHtml(html: string, chars: number): string {
  return truncate(stripHtml(html), chars);
}

/** Plain-text, truncated preview of a status's HTML content. */
export function previewText(status: mastodon.v1.Status, chars: number): string {
  return previewHtml(status.content, chars);
}

/** How a server-side filter (v2 filters) asks us to show a status. */
export interface FilterVerdict {
  action: 'hide' | 'warn';
  /** Titles of the matching filters, for the "Filtered: …" notice. */
  title: string;
}

/**
 * The strictest `hide`/`warn` filter matching a status or the boost wrapping it.
 * `blur` (media only) is left to the media renderer and returns undefined here.
 */
export function filterVerdict(post: mastodon.v1.Status): FilterVerdict | undefined {
  const results = [...(post.filtered ?? []), ...(post.reblog?.filtered ?? [])];
  const hide = results.find((r) => r.filter.filterAction === 'hide');
  if (hide) return { action: 'hide', title: hide.filter.title };
  const warns = results.filter((r) => r.filter.filterAction === 'warn');
  if (warns.length === 0) return undefined;
  return { action: 'warn', title: [...new Set(warns.map((r) => r.filter.title))].join(', ') };
}
