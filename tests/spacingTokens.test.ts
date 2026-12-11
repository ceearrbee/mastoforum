import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tokenNames = (css: string) =>
  [...css.matchAll(/--cds-spacing-(\d+)\s*:/g)].map((m) => m[1]);

describe('--cds-spacing tokens', () => {
  // A typo like var(--cds-spacing-14) resolves to nothing and drops the declaration silently.
  it('every var(--cds-spacing-NN) in src CSS names a token Carbon or carbon-spacing.css defines', () => {
    const known = new Set([
      ...tokenNames(readFileSync(path.join(ROOT, 'node_modules/@carbon/styles/css/styles.css'), 'utf8')),
      ...tokenNames(readFileSync(path.join(ROOT, 'src/styles/carbon-spacing.css'), 'utf8')),
    ]);
    const unknown: string[] = [];
    const files = readdirSync(path.join(ROOT, 'src'), { recursive: true, encoding: 'utf8' });
    for (const rel of files.filter((f) => f.endsWith('.css'))) {
      const css = readFileSync(path.join(ROOT, 'src', rel), 'utf8');
      for (const m of css.matchAll(/var\(\s*--cds-spacing-(\d+)\s*[,)]/g)) {
        if (!known.has(m[1])) unknown.push(`${rel}: ${m[0]}`);
      }
    }
    expect(known.size, 'spacing tokens found').toBeGreaterThanOrEqual(13);
    expect(unknown).toEqual([]);
  });
});
