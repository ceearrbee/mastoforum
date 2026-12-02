import { describe, expect, it } from 'vitest';
import type { mastodon } from 'masto';
import { buildFlat, buildOrdered, collapseSubtrees, groupBranches } from './thread';

function st(id: string, inReplyToId: string | null, createdAt: string): mastodon.v1.Status {
  return { id, inReplyToId, createdAt } as unknown as mastodon.v1.Status;
}

describe('buildOrdered', () => {
  it('places ancestors before main, descendants after, ordered by tree', () => {
    const main = st('M', 'P', '2025-01-01T00:00:00Z');
    const ancestors = [st('P', null, '2024-12-31T00:00:00Z')];
    const descendants = [
      st('C1', 'M', '2025-01-02T00:00:00Z'),
      st('C2', 'M', '2025-01-03T00:00:00Z'),
      st('GC1', 'C1', '2025-01-02T01:00:00Z'),
    ];
    const out = buildOrdered(ancestors, main, descendants);
    expect(out.map((o) => o.post.id)).toEqual(['P', 'M', 'C1', 'GC1', 'C2']);
  });

  it('indents descendants by depth, ancestors and main at depth 0', () => {
    const main = st('M', null, '2025-01-01T00:00:00Z');
    const descendants = [
      st('C1', 'M', '2025-01-02T00:00:00Z'),
      st('GC1', 'C1', '2025-01-02T01:00:00Z'),
      st('GGC1', 'GC1', '2025-01-02T02:00:00Z'),
    ];
    const out = buildOrdered([], main, descendants);
    expect(out.map((o) => o.depth)).toEqual([0, 1, 2, 3]);
  });

  it('sorts siblings chronologically', () => {
    const main = st('M', null, '2025-01-01T00:00:00Z');
    const descendants = [
      st('B', 'M', '2025-01-03T00:00:00Z'),
      st('A', 'M', '2025-01-02T00:00:00Z'),
    ];
    const out = buildOrdered([], main, descendants);
    expect(out.map((o) => o.post.id)).toEqual(['M', 'A', 'B']);
  });

  it('attaches orphan descendants (missing parent) to main', () => {
    const main = st('M', null, '2025-01-01T00:00:00Z');
    const descendants = [st('orphan', 'missing', '2025-01-02T00:00:00Z')];
    const out = buildOrdered([], main, descendants);
    expect(out.map((o) => o.post.id)).toEqual(['M', 'orphan']);
  });
});

describe('buildFlat', () => {
  it('orders ancestors, main, and descendants chronologically', () => {
    const main = st('M', 'P', '2025-01-01T12:00:00Z');
    const ancestors = [st('P', null, '2025-01-01T10:00:00Z')];
    const descendants = [
      st('B', 'M', '2025-01-01T14:00:00Z'),
      st('A', 'M', '2025-01-01T13:00:00Z'),
    ];
    const out = buildFlat(ancestors, main, descendants);
    expect(out.map((f) => f.post.id)).toEqual(['P', 'M', 'A', 'B']);
  });

  it('omits quoteOf when reply directly follows its parent', () => {
    const main = st('M', null, '2025-01-01T10:00:00Z');
    const reply = st('R', 'M', '2025-01-01T11:00:00Z');
    const out = buildFlat([], main, [reply]);
    expect(out[1].quoteOf).toBeUndefined();
  });

  it('sets quoteOf when reply jumps back to an earlier post', () => {
    const main = st('M', null, '2025-01-01T10:00:00Z');
    const r1 = st('R1', 'M', '2025-01-01T11:00:00Z');
    // R2 replies to M but is rendered after R1, so it needs quote context.
    const r2 = st('R2', 'M', '2025-01-01T12:00:00Z');
    const out = buildFlat([], main, [r1, r2]);
    expect(out[2].post.id).toBe('R2');
    expect(out[2].quoteOf?.id).toBe('M');
  });

  it('leaves quoteOf undefined when the parent is not in the context', () => {
    const main = st('M', null, '2025-01-01T10:00:00Z');
    const orphan = st('O', 'missing', '2025-01-01T11:00:00Z');
    const out = buildFlat([], main, [orphan]);
    expect(out[1].post.id).toBe('O');
    expect(out[1].quoteOf).toBeUndefined();
  });
});

describe('collapseSubtrees', () => {
  const main = st('M', null, '2025-01-01T00:00:00Z');
  const descendants = [
    st('C1', 'M', '2025-01-02T00:00:00Z'),
    st('GC1', 'C1', '2025-01-02T01:00:00Z'),
    st('GGC1', 'GC1', '2025-01-02T02:00:00Z'),
    st('C2', 'M', '2025-01-03T00:00:00Z'),
  ];
  const ordered = buildOrdered([], main, descendants);

  it('keeps everything when nothing is collapsed', () => {
    const out = collapseSubtrees(ordered, () => false);
    expect(out.map((o) => o.post.id)).toEqual(['M', 'C1', 'GC1', 'GGC1', 'C2']);
    expect(out.every((o) => o.hiddenReplies === 0)).toBe(true);
  });

  it('hides the whole subtree under a collapsed post', () => {
    const out = collapseSubtrees(ordered, (p) => p.id === 'C1');
    expect(out.map((o) => o.post.id)).toEqual(['M', 'C1', 'C2']);
    expect(out.find((o) => o.post.id === 'C1')?.hiddenReplies).toBe(2);
  });

  it('counts a collapsed root\'s entire subtree', () => {
    const out = collapseSubtrees(ordered, (p) => p.id === 'M');
    expect(out.map((o) => o.post.id)).toEqual(['M']);
    expect(out[0].hiddenReplies).toBe(4);
  });

  it('does not double-count a collapsed post nested inside another', () => {
    const out = collapseSubtrees(ordered, (p) => p.id === 'C1' || p.id === 'GC1');
    expect(out.map((o) => o.post.id)).toEqual(['M', 'C1', 'C2']);
    expect(out.find((o) => o.post.id === 'C1')?.hiddenReplies).toBe(2);
  });

  it('reports the uncollapsed position so post numbers stay stable', () => {
    const out = collapseSubtrees(ordered, (p) => p.id === 'C1');
    expect(out.map((o) => o.index)).toEqual([0, 1, 4]);
  });

  it('collapsing a leaf hides nothing', () => {
    const out = collapseSubtrees(ordered, (p) => p.id === 'C2');
    expect(out.map((o) => o.post.id)).toEqual(['M', 'C1', 'GC1', 'GGC1', 'C2']);
    expect(out.at(-1)?.hiddenReplies).toBe(0);
  });
});

describe('groupBranches', () => {
  const depths = (...ds: number[]) => ds.map((depth) => ({ depth }));

  it('returns nothing for an empty thread', () => {
    expect(groupBranches([])).toEqual([]);
  });

  it('keeps ancestors and the main post alone, and gives each direct reply its subtree', () => {
    // ancestor, main, then reply (with a nested chain), reply, reply (with one child)
    const out = groupBranches(depths(0, 0, 1, 2, 3, 1, 1, 2));
    expect(out).toEqual([
      { start: 0, end: 1 },
      { start: 1, end: 2 },
      { start: 2, end: 5 },
      { start: 5, end: 6 },
      { start: 6, end: 8 },
    ]);
  });

  it('covers every entry exactly once, in order', () => {
    const out = groupBranches(depths(0, 1, 2, 2, 1, 2, 3, 4, 1));
    expect(out[0].start).toBe(0);
    for (let i = 1; i < out.length; i++) expect(out[i].start).toBe(out[i - 1].end);
    expect(out.at(-1)?.end).toBe(9);
  });

  it('starts a branch for a first entry that is already deep', () => {
    expect(groupBranches(depths(3, 4, 1))).toEqual([
      { start: 0, end: 2 },
      { start: 2, end: 3 },
    ]);
  });

  it('honours a different head depth', () => {
    expect(groupBranches(depths(0, 1, 2, 1, 2), 0)).toEqual([{ start: 0, end: 5 }]);
  });
});
