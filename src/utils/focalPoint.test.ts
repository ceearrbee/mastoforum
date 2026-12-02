import { describe, expect, it } from 'vitest';
import {
  focalPointFromClick,
  focalPointToPercent,
  formatFocus,
  nudgeFocalPoint,
} from './focalPoint';

const rect = { left: 100, top: 50, width: 200, height: 100 };

describe('focalPointFromClick', () => {
  it('maps the centre to 0,0', () => {
    expect(focalPointFromClick(rect, 200, 100)).toEqual({ x: 0, y: 0 });
  });

  it('maps the top-left corner to -1,1 (y is up)', () => {
    expect(focalPointFromClick(rect, 100, 50)).toEqual({ x: -1, y: 1 });
  });

  it('maps the bottom-right corner to 1,-1', () => {
    expect(focalPointFromClick(rect, 300, 150)).toEqual({ x: 1, y: -1 });
  });

  it('clamps clicks outside the box', () => {
    expect(focalPointFromClick(rect, 900, -900)).toEqual({ x: 1, y: 1 });
  });

  it('rounds to two decimals', () => {
    expect(focalPointFromClick(rect, 133, 50).x).toBe(-0.67);
  });

  it('falls back to the centre for a zero-size box', () => {
    expect(focalPointFromClick({ left: 0, top: 0, width: 0, height: 0 }, 5, 5)).toEqual({
      x: 0,
      y: 0,
    });
  });
});

describe('nudgeFocalPoint', () => {
  it('starts from the centre', () => {
    expect(nudgeFocalPoint(undefined, 1, 0)).toEqual({ x: 0.1, y: 0 });
  });

  it('moves up and left and clamps at the edge', () => {
    expect(nudgeFocalPoint({ x: -0.95, y: 0.95 }, -1, 1)).toEqual({ x: -1, y: 1 });
  });
});

describe('formatFocus', () => {
  it('formats as "x,y" with two decimals', () => {
    expect(formatFocus({ x: -0.5, y: 1 })).toBe('-0.50,1.00');
  });
});

describe('focalPointToPercent', () => {
  it('inverts the click mapping', () => {
    expect(focalPointToPercent({ x: -1, y: 1 })).toEqual({ left: 0, top: 0 });
    expect(focalPointToPercent({ x: 0, y: 0 })).toEqual({ left: 50, top: 50 });
  });
});
