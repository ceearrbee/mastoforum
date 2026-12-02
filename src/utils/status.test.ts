import { describe, expect, it } from 'vitest';
import type { mastodon } from 'masto';
import {
  filterVerdict,
  originLink,
  previewHtml,
  previewText,
  statusTitle,
  UNTITLED_TOPIC,
} from './status';
import { TOPIC_PREVIEW_CHARS } from '../config';

const status = (extra: Partial<mastodon.v1.Status>) =>
  ({ content: '', spoilerText: '', ...extra }) as unknown as mastodon.v1.Status;

describe('previewHtml', () => {
  it('strips markup and decodes entities', () => {
    expect(previewHtml('<p>Tom &amp; <b>Jerry</b></p>', 50)).toBe('Tom & Jerry');
  });

  it('truncates past the limit with an ellipsis', () => {
    expect(previewHtml('<p>abcdefghij</p>', 5)).toBe('abcde…');
  });
});

describe('previewText', () => {
  it('previews the status content with the same rules as previewHtml', () => {
    const s = status({ content: '<p>abcdefghij</p>' });
    expect(previewText(s, 5)).toBe(previewHtml(s.content, 5));
  });
});

describe('statusTitle', () => {
  it('prefers spoiler text', () => {
    expect(statusTitle(status({ spoilerText: 'CW', content: '<p>body</p>' }))).toBe('CW');
  });

  it('falls back to a truncated content preview', () => {
    const long = 'x'.repeat(TOPIC_PREVIEW_CHARS + 20);
    expect(statusTitle(status({ content: `<p>${long}</p>` }))).toBe(
      `${'x'.repeat(TOPIC_PREVIEW_CHARS)}…`,
    );
  });

  it('uses the first non-empty line only', () => {
    const content = '<p>Session 4 recap<br>We fought</p><p>more</p>';
    expect(statusTitle(status({ content }))).toBe('Session 4 recap');
  });

  it('cuts long lines at a word boundary', () => {
    const words = 'alpha beta gamma delta '.repeat(5);
    const title = statusTitle(status({ content: `<p>${words}</p>` }));
    expect(title.endsWith('…')).toBe(true);
    expect(title.length).toBeLessThanOrEqual(TOPIC_PREVIEW_CHARS + 1);
    expect(words.startsWith(`${title.slice(0, -1)} `)).toBe(true);
  });

  it('uses the untitled fallback for an empty post', () => {
    expect(statusTitle(status({}))).toBe(UNTITLED_TOPIC);
  });
});

describe('filterVerdict', () => {
  const match = (title: string, filterAction: 'hide' | 'warn' | 'blur') =>
    ({ filter: { title, filterAction }, keywordMatches: null, statusMatches: null }) as never;

  it('returns undefined when nothing matched', () => {
    expect(filterVerdict(status({}))).toBeUndefined();
  });

  it('prefers hide over warn', () => {
    const s = status({ filtered: [match('Spoilers', 'warn'), match('Politics', 'hide')] });
    expect(filterVerdict(s)).toEqual({ action: 'hide', title: 'Politics' });
  });

  it('joins warn titles and ignores blur', () => {
    const s = status({
      filtered: [match('Spoilers', 'warn'), match('Media', 'blur'), match('Sport', 'warn')],
    });
    expect(filterVerdict(s)).toEqual({ action: 'warn', title: 'Spoilers, Sport' });
  });

  it('reads the boosted status filters', () => {
    const s = status({ reblog: status({ filtered: [match('Spoilers', 'warn')] }) });
    expect(filterVerdict(s)?.action).toBe('warn');
  });
});

describe('originLink', () => {
  it('prefers url and reports its host', () => {
    const post = { url: 'https://a.example/@x/1', uri: 'https://a.example/users/x/1' };
    expect(originLink(post)).toEqual({ href: 'https://a.example/@x/1', host: 'a.example' });
  });

  it('falls back to uri when url is null', () => {
    expect(originLink({ url: null, uri: 'https://b.example/s/2' })?.host).toBe('b.example');
  });

  it('rejects non-http schemes', () => {
    expect(originLink({ url: 'javascript:alert(1)', uri: 'x' })).toBeNull();
  });
});
