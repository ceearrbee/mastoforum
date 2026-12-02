import { useState } from 'react';
import { vi } from 'vitest';

/**
 * Stand-in for `@tanstack/react-virtual` in jsdom, which has no layout. Mounts a
 * fixed window of items; `scrollToIndex` moves the window so the target is in it.
 * Use via `vi.mock('@tanstack/react-virtual', () => import('../test/fakeVirtualizer'))`.
 */
export const fakeVirtualizer = {
  /** How many items are mounted at once. */
  windowSize: 5,
  /** Every `scrollToIndex` call the component made. */
  scrollToIndex: vi.fn(),
  reset() {
    this.windowSize = 5;
    this.scrollToIndex.mockClear();
  },
};

const ITEM_HEIGHT = 100;

interface FakeRange {
  startIndex: number;
  endIndex: number;
  overscan: number;
  count: number;
}

interface FakeOptions {
  count: number;
  getItemKey: (index: number) => string | number;
  rangeExtractor?: (range: FakeRange) => number[];
}

export const defaultRangeExtractor = (range: FakeRange): number[] =>
  Array.from({ length: range.endIndex - range.startIndex + 1 }, (_, i) => range.startIndex + i);

export function useWindowVirtualizer(options: FakeOptions) {
  const [start, setStart] = useState(0);
  const range: FakeRange = {
    startIndex: start,
    endIndex: Math.min(options.count - 1, start + fakeVirtualizer.windowSize - 1),
    overscan: 0,
    count: options.count,
  };
  const indexes = (options.rangeExtractor ?? defaultRangeExtractor)(range);
  return {
    getTotalSize: () => options.count * ITEM_HEIGHT,
    getVirtualItems: () =>
      indexes.map((index) => ({
        index,
        key: options.getItemKey(index),
        start: index * ITEM_HEIGHT,
        end: (index + 1) * ITEM_HEIGHT,
        size: ITEM_HEIGHT,
        lane: 0,
      })),
    measureElement: () => {
      // Heights are fixed, so there is nothing to measure.
    },
    scrollToIndex: (index: number, scrollOptions?: unknown) => {
      fakeVirtualizer.scrollToIndex(index, scrollOptions);
      setStart(Math.max(0, Math.min(options.count - fakeVirtualizer.windowSize, index - 2)));
    },
  };
}
