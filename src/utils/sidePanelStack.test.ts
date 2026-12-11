import { describe, expect, it } from 'vitest';
import { isTopSidePanel, popSidePanel, pushSidePanel } from './sidePanelStack';

/** Carbon closes every stacked panel on one Escape, so only the newest may handle it. */
describe('sidePanelStack', () => {
  it('makes only the newest pushed panel topmost', () => {
    const first = pushSidePanel();
    try {
      const second = pushSidePanel();
      try {
        expect(isTopSidePanel(first)).toBe(false);
        expect(isTopSidePanel(second)).toBe(true);
      } finally {
        popSidePanel(second);
      }
      expect(isTopSidePanel(first)).toBe(true);
    } finally {
      popSidePanel(first);
    }
  });

  it('leaves the stack coherent when the newest panel unmounts first', () => {
    const a = pushSidePanel();
    const b = pushSidePanel();
    const c = pushSidePanel();
    try {
      popSidePanel(c);
      popSidePanel(b);
      expect(isTopSidePanel(a)).toBe(true);
      // Popping something already removed must not corrupt the stack.
      popSidePanel(c);
      expect(isTopSidePanel(a)).toBe(true);
    } finally {
      popSidePanel(a);
      popSidePanel(b);
      popSidePanel(c);
    }
  });

  it('reports an unknown token as not topmost while others are open', () => {
    const known = pushSidePanel();
    try {
      expect(isTopSidePanel(Symbol('never-pushed'))).toBe(false);
    } finally {
      popSidePanel(known);
    }
  });

  it('reports the only open panel as topmost', () => {
    const only = pushSidePanel();
    try {
      expect(isTopSidePanel(only)).toBe(true);
    } finally {
      popSidePanel(only);
    }
  });
});
