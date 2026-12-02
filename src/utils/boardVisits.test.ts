import { afterEach, describe, expect, it } from 'vitest';
import { boardHasNews, getBoardVisits, recordBoardVisit } from './boardVisits';

afterEach(() => localStorage.clear());

describe('boardVisits', () => {
  it('records visits under the lower-cased tag', () => {
    recordBoardVisit('DnD', 1000);
    expect(getBoardVisits()).toEqual({ dnd: 1000 });
  });

  it('ignores corrupt storage', () => {
    localStorage.setItem('board_visits', '[1,2]');
    expect(getBoardVisits()).toEqual({});
    localStorage.setItem('board_visits', '{"a":"x","b":5}');
    expect(getBoardVisits()).toEqual({ b: 5 });
  });
});

describe('boardHasNews', () => {
  const at = '2026-01-02T00:00:00Z';
  const t = new Date(at).getTime();

  it('is true for a never-visited board with topics', () => {
    expect(boardHasNews({}, 'dnd', at)).toBe(true);
  });

  it('compares the newest topic with the last visit', () => {
    expect(boardHasNews({ dnd: t - 1 }, 'DnD', at)).toBe(true);
    expect(boardHasNews({ dnd: t + 1 }, 'dnd', at)).toBe(false);
  });

  it('is false when the board has no topics', () => {
    expect(boardHasNews({}, 'dnd', undefined)).toBe(false);
  });
});
