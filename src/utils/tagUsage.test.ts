import { describe, expect, it } from 'vitest';
import type { mastodon } from 'masto';
import { usesToday, weeklyUsage, weeklyUsageLabel } from './tagUsage';

const day = (n: number, uses: string, accounts: string) => ({ day: String(n * 86400), uses, accounts });
const tag = (history: unknown) => ({ history }) as unknown as mastodon.v1.Tag;

describe('usesToday', () => {
  it('reads the newest day of history', () => {
    expect(usesToday(tag([day(2, '7', '1'), day(1, '3', '1')]))).toBe(7);
  });

  it('is 0 without history or with junk', () => {
    expect(usesToday(tag(undefined))).toBe(0);
    expect(usesToday(tag([{ uses: 'x' }]))).toBe(0);
  });
});

describe('weeklyUsage', () => {
  it('sums posts over the newest 7 days and takes the busiest day for people', () => {
    const history = Array.from({ length: 7 }, (_, i) => day(10 - i, '2', String(i + 1)));
    expect(weeklyUsage(tag(history))).toEqual({ posts: 14, peakPeople: 7 });
  });

  it('does not add daily accounts together', () => {
    const history = Array.from({ length: 7 }, (_, i) => day(10 - i, '3', '4'));
    expect(weeklyUsage(tag(history))).toEqual({ posts: 21, peakPeople: 4 });
  });

  it('ignores entries older than 7 days, whatever the array order', () => {
    const history = Array.from({ length: 10 }, (_, i) => day(10 - i, '1', '1'));
    // Oldest first: the same 7 newest days still win.
    expect(weeklyUsage(tag([...history].reverse()))).toEqual({ posts: 7, peakPeople: 1 });
    history[9] = day(1, '500', '500');
    expect(weeklyUsage(tag(history))).toEqual({ posts: 7, peakPeople: 1 });
  });

  it('sums a short history as is and treats junk counts as 0', () => {
    expect(weeklyUsage(tag([day(2, '4', '2'), day(1, 'x', 'y')]))).toEqual({
      posts: 4,
      peakPeople: 2,
    });
  });

  it('is null for empty or missing history (GoToSocial)', () => {
    expect(weeklyUsage(tag([]))).toBeNull();
    expect(weeklyUsage(tag(undefined))).toBeNull();
    expect(weeklyUsage(tag(null))).toBeNull();
  });
});

describe('weeklyUsageLabel', () => {
  it('reads as a sentence with plural agreement', () => {
    expect(weeklyUsageLabel({ posts: 14, peakPeople: 7 })).toBe(
      '14 posts this week, 7 people on the busiest day',
    );
    expect(weeklyUsageLabel({ posts: 1, peakPeople: 1 })).toBe(
      '1 post this week, 1 person on the busiest day',
    );
  });

  it('drops the people figure when no accounts are reported', () => {
    expect(weeklyUsageLabel({ posts: 0, peakPeople: 0 })).toBe('0 posts this week');
  });
});
