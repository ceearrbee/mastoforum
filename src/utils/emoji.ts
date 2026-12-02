import type { mastodon } from 'masto';

type CustomEmoji = mastodon.v1.CustomEmoji;

/** Emoji matching `query` for `:short` autocomplete: prefix matches first, then substring, both A-Z. */
export function matchEmojis(
  emojis: ReadonlyArray<CustomEmoji>,
  query: string,
  limit = 6,
): CustomEmoji[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const prefix: CustomEmoji[] = [];
  const inside: CustomEmoji[] = [];
  for (const e of emojis) {
    const code = e.shortcode.toLowerCase();
    if (code.startsWith(q)) prefix.push(e);
    else if (code.includes(q)) inside.push(e);
  }
  const byCode = (a: CustomEmoji, b: CustomEmoji) => a.shortcode.localeCompare(b.shortcode);
  return [...prefix.sort(byCode), ...inside.sort(byCode)].slice(0, limit);
}

export interface EmojiGroup {
  category: string;
  emojis: CustomEmoji[];
}

/** Picker contents: filter by shortcode substring, then group by category (uncategorised last). */
export function groupEmojis(emojis: ReadonlyArray<CustomEmoji>, query = ''): EmojiGroup[] {
  const q = query.trim().toLowerCase();
  const groups = new Map<string, CustomEmoji[]>();
  for (const e of emojis) {
    if (q && !e.shortcode.toLowerCase().includes(q)) continue;
    const key = e.category?.trim() ?? '';
    const list = groups.get(key);
    if (list) list.push(e);
    else groups.set(key, [e]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)))
    .map(([category, list]) => ({
      category,
      emojis: list.sort((a, b) => a.shortcode.localeCompare(b.shortcode)),
    }));
}

/** Text to insert for a picked emoji; adds a leading space when it would butt against a word. */
export function emojiInsertText(shortcode: string, textBeforeCursor: string): string {
  const lead = /\w$/.test(textBeforeCursor) ? ' ' : '';
  return `${lead}:${shortcode}: `;
}
