import { describe, expect, it } from 'vitest';
import type { mastodon } from 'masto';
import { emojiInsertText, groupEmojis, matchEmojis } from './emoji';

const emoji = (shortcode: string, category?: string | null) =>
  ({
    shortcode,
    url: `https://e.example/${shortcode}.png`,
    staticUrl: `https://e.example/${shortcode}.png`,
    visibleInPicker: true,
    category,
  }) as mastodon.v1.CustomEmoji;

const set = [
  emoji('blobcat'),
  emoji('catjam', 'memes'),
  emoji('blobhaj', 'blobs'),
  emoji('big_cat', 'blobs'),
  emoji('party', 'memes'),
];

describe('matchEmojis', () => {
  it('returns nothing for an empty query', () => {
    expect(matchEmojis(set, '')).toEqual([]);
  });

  it('puts prefix matches before substring matches', () => {
    expect(matchEmojis(set, 'cat').map((e) => e.shortcode)).toEqual([
      'catjam',
      'big_cat',
      'blobcat',
    ]);
  });

  it('is case-insensitive', () => {
    expect(matchEmojis(set, 'BLOB').map((e) => e.shortcode)).toEqual(['blobcat', 'blobhaj']);
  });

  it('honours the limit', () => {
    expect(matchEmojis(set, 'b', 2)).toHaveLength(2);
  });
});

describe('groupEmojis', () => {
  it('groups by category, A-Z, with uncategorised last', () => {
    const groups = groupEmojis(set);
    expect(groups.map((g) => g.category)).toEqual(['blobs', 'memes', '']);
    expect(groups[0].emojis.map((e) => e.shortcode)).toEqual(['big_cat', 'blobhaj']);
  });

  it('filters by shortcode substring and drops empty groups', () => {
    const groups = groupEmojis(set, 'jam');
    expect(groups).toHaveLength(1);
    expect(groups[0].emojis.map((e) => e.shortcode)).toEqual(['catjam']);
  });

  it('treats a null category as uncategorised', () => {
    expect(groupEmojis([emoji('x', null)])[0].category).toBe('');
  });
});

describe('emojiInsertText', () => {
  it('adds a leading space after a word character', () => {
    expect(emojiInsertText('blobcat', 'hi')).toBe(' :blobcat: ');
  });

  it('does not add one at line start or after whitespace', () => {
    expect(emojiInsertText('blobcat', '')).toBe(':blobcat: ');
    expect(emojiInsertText('blobcat', 'hi ')).toBe(':blobcat: ');
  });
});
