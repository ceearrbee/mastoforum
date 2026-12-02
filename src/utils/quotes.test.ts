import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRestAPIClient, type mastodon } from 'masto';
import {
  defaultQuotePolicy,
  quoteAvailability,
  quoteParams,
  quotePlaceholder,
  quoteView,
  quoteVisibilityFloor,
} from './quotes';
import { createStatusWithLocalFallback } from './composeStatus';

type Current = 'automatic' | 'manual' | 'denied' | 'unknown';
const post = (
  current: Current | undefined,
  extra: Partial<mastodon.v1.Status> = {},
): mastodon.v1.Status =>
  ({
    id: 'q1',
    visibility: 'public',
    account: { id: 'author' },
    quoteApproval: current ? { automatic: [], manual: [], currentUser: current } : undefined,
    ...extra,
  }) as unknown as mastodon.v1.Status;

const ctx = { supported: true, ownAccountId: 'me' };

describe('quoteAvailability', () => {
  it('hides the button on servers without quote support, whatever the post says', () => {
    expect(quoteAvailability(post('automatic'), { ...ctx, supported: false })).toEqual({
      kind: 'unsupported',
    });
  });

  it('hides the button when the post carries no approval summary', () => {
    expect(quoteAvailability(post(undefined), ctx)).toEqual({ kind: 'unsupported' });
  });

  it('allows an automatic approval', () => {
    expect(quoteAvailability(post('automatic'), ctx)).toEqual({ kind: 'allowed' });
  });

  it('explains manual approval', () => {
    const result = quoteAvailability(post('manual'), ctx);
    expect(result.kind).toBe('manual');
    expect(result).toMatchObject({ note: expect.stringMatching(/reviews quotes/i) });
  });

  it('disables a denied post and says why', () => {
    expect(quoteAvailability(post('denied'), ctx)).toMatchObject({
      kind: 'denied',
      reason: expect.stringMatching(/does not allow/i),
    });
  });

  it('allows an unknown policy with a warning that the quote may be declined', () => {
    expect(quoteAvailability(post('unknown'), ctx)).toMatchObject({
      kind: 'allowed',
      note: expect.stringMatching(/may be declined/i),
    });
  });

  it('treats an unrecognised current_user value like unknown', () => {
    const odd = post('automatic', {
      quoteApproval: { automatic: [], manual: [], currentUser: 'someday' },
    } as unknown as Partial<mastodon.v1.Status>);
    expect(quoteAvailability(odd, ctx).kind).toBe('allowed');
  });

  it('lets authors quote their own posts even when the summary says denied', () => {
    expect(quoteAvailability(post('denied', { account: { id: 'me' } } as never), ctx)).toEqual({
      kind: 'allowed',
    });
  });

  it('never allows quoting a private mention, own post included', () => {
    expect(quoteAvailability(post('automatic', { visibility: 'direct' }), ctx).kind).toBe('denied');
    const own = post('automatic', { visibility: 'direct', account: { id: 'me' } } as never);
    expect(quoteAvailability(own, ctx).kind).toBe('denied');
  });
});

describe('quoteParams', () => {
  it('sends nothing on servers without quote support', () => {
    expect(
      quoteParams({ supported: false, quotedStatusId: '9', choice: 'nobody', visibility: 'public' }),
    ).toEqual({});
  });

  it('sends the quoted id and a chosen policy', () => {
    expect(
      quoteParams({ supported: true, quotedStatusId: '9', choice: 'followers', visibility: 'public' }),
    ).toEqual({ quotedStatusId: '9', quoteApprovalPolicy: 'followers' });
  });

  it('leaves the policy out when the author kept the server default', () => {
    expect(
      quoteParams({ supported: true, quotedStatusId: '9', choice: 'default', visibility: 'unlisted' }),
    ).toEqual({ quotedStatusId: '9' });
  });

  it('sends a policy for an ordinary post that quotes nothing', () => {
    expect(quoteParams({ supported: true, choice: 'nobody', visibility: 'public' })).toEqual({
      quoteApprovalPolicy: 'nobody',
    });
  });

  it.each(['private', 'direct'])('omits the policy for %s posts, which the server fixes to nobody', (visibility) => {
    expect(quoteParams({ supported: true, quotedStatusId: '9', choice: 'public', visibility })).toEqual({
      quotedStatusId: '9',
    });
  });
});

describe('quote request on the wire', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('serialises to quoted_status_id and quote_approval_policy', async () => {
    const seen: { url: string; body: string; auth: string | null }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (req: Request) => {
        seen.push({ url: req.url, body: await req.clone().text(), auth: req.headers.get('authorization') });
        return new Response(JSON.stringify({ id: 'new' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
    const client = createRestAPIClient({ url: 'https://home.example', accessToken: 'tok' });
    await createStatusWithLocalFallback(
      client,
      {
        status: 'hello',
        visibility: 'public',
        ...quoteParams({ supported: true, quotedStatusId: '9', choice: 'followers', visibility: 'public' }),
      },
      'key-1',
    );
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe('https://home.example/api/v1/statuses');
    expect(JSON.parse(seen[0].body)).toEqual({
      status: 'hello',
      visibility: 'public',
      quoted_status_id: '9',
      quote_approval_policy: 'followers',
    });
    expect(seen[0].auth).toBe('Bearer tok');
  });
});

describe('defaultQuotePolicy', () => {
  it('prefers the posting:default:quote_policy preference', () => {
    expect(
      defaultQuotePolicy({ 'posting:default:quote_policy': 'nobody' }, { quotePolicy: 'public' }),
    ).toBe('nobody');
  });

  it("falls back to the account's source.quote_policy", () => {
    expect(defaultQuotePolicy({}, { quotePolicy: 'followers' })).toBe('followers');
    expect(defaultQuotePolicy(undefined, { quotePolicy: 'public' })).toBe('public');
  });

  it('is null when the server reports nothing usable', () => {
    expect(defaultQuotePolicy(undefined, undefined)).toBeNull();
    expect(defaultQuotePolicy({ 'posting:default:quote_policy': 'bogus' }, { quotePolicy: 'following' })).toBeNull();
  });
});

describe('quoteVisibilityFloor', () => {
  it('limits a quote of a followers-only post to followers', () => {
    expect(quoteVisibilityFloor({ visibility: 'private' })).toBe('private');
  });

  it('adds no floor for other visibilities or no quote', () => {
    expect(quoteVisibilityFloor({ visibility: 'public' })).toBeUndefined();
    expect(quoteVisibilityFloor({ visibility: 'unlisted' })).toBeUndefined();
    expect(quoteVisibilityFloor(undefined)).toBeUndefined();
  });
});

describe('quotePlaceholder and quoteView', () => {
  it('has a distinct notice for each unavailable state', () => {
    const states = [
      'pending',
      'rejected',
      'revoked',
      'deleted',
      'unauthorized',
      'blocked_account',
      'blocked_domain',
      'muted_account',
    ];
    const notices = states.map((s) => quotePlaceholder(s));
    expect(notices.every((n) => typeof n === 'string' && n.length > 0)).toBe(true);
    expect(new Set(notices).size).toBe(states.length);
  });

  it('has no notice for an accepted quote and a generic one for an unknown state', () => {
    expect(quotePlaceholder('accepted')).toBeNull();
    expect(quotePlaceholder('from_the_future')).toMatch(/unavailable/i);
  });

  it('draws an accepted quote with its embedded post', () => {
    const quoted = { id: 'x' } as mastodon.v1.Status;
    expect(quoteView({ state: 'accepted', quotedStatus: quoted })).toEqual({ kind: 'post', post: quoted });
  });

  it('draws an accepted shallow quote as a link', () => {
    expect(quoteView({ state: 'accepted', quotedStatusId: '7' })).toEqual({ kind: 'link', id: '7' });
  });

  it('draws a pending quote as a notice even though no post came back', () => {
    expect(quoteView({ state: 'pending', quotedStatus: null })).toMatchObject({
      kind: 'notice',
      text: expect.stringMatching(/awaiting approval/i),
    });
  });

  it('keeps showing an embedded post from servers that send a quote without a state', () => {
    const quoted = { id: 'x' } as mastodon.v1.Status;
    const legacy = { quotedStatus: quoted } as unknown as mastodon.v1.Status['quote'];
    expect(quoteView(legacy)).toEqual({ kind: 'post', post: quoted });
  });

  it('draws nothing without a quote', () => {
    expect(quoteView(undefined)).toBeNull();
    expect(quoteView(null)).toBeNull();
  });
});
