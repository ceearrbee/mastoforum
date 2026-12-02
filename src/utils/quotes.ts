import type { mastodon } from 'masto';

type QuoteState = mastodon.v1.Quote['state'];

export type QuotePolicy = mastodon.rest.v1.QuoteApprovalPolicy;

/** Whether the Quote button applies to a post, and what to tell the reader. */
export type QuoteAvailability =
  | { kind: 'unsupported' }
  | { kind: 'denied'; reason: string }
  | { kind: 'manual'; note: string }
  | { kind: 'allowed'; note?: string };

interface AvailabilityContext {
  /** True on a server that offers quote authoring (Mastodon 4.5+). */
  supported: boolean;
  ownAccountId?: string;
}

export const MANUAL_QUOTE_NOTE = 'The author reviews quotes before they appear.';

/**
 * Applies the target's `quote_approval.current_user` to the Quote button. An author
 * may quote their own posts except private mentions. A post with no approval summary
 * comes from a server without quote support, so the button stays hidden.
 */
export function quoteAvailability(
  status: mastodon.v1.Status,
  { supported, ownAccountId }: AvailabilityContext,
): QuoteAvailability {
  if (!supported) return { kind: 'unsupported' };
  if (status.visibility === 'direct') {
    return { kind: 'denied', reason: 'Private mentions cannot be quoted.' };
  }
  if (ownAccountId && status.account.id === ownAccountId) return { kind: 'allowed' };
  const current = status.quoteApproval?.currentUser;
  if (!current) return { kind: 'unsupported' };
  switch (current) {
    case 'automatic':
      return { kind: 'allowed' };
    case 'manual':
      return { kind: 'manual', note: MANUAL_QUOTE_NOTE };
    case 'denied':
      return { kind: 'denied', reason: 'The author does not allow quotes of this post.' };
    default:
      return {
        kind: 'allowed',
        note: 'This server could not confirm that quoting is allowed. The quote may be declined.',
      };
  }
}

export const QUOTE_POLICY_LABEL: Record<QuotePolicy, string> = {
  public: 'Anyone',
  followers: 'Followers only',
  nobody: 'Nobody',
};

/** `'default'` leaves the choice to the server, which then applies the account's own default. */
export type QuotePolicyChoice = QuotePolicy | 'default';

function asPolicy(value: unknown): QuotePolicy | null {
  return value === 'public' || value === 'followers' || value === 'nobody' ? value : null;
}

/**
 * The account's default quote policy: the `posting:default:quote_policy` preference when
 * the server sends it, else `source.quote_policy` from verify_credentials; null when neither.
 */
export function defaultQuotePolicy(
  preferences: unknown,
  accountSource: { quotePolicy?: unknown } | null | undefined,
): QuotePolicy | null {
  const fromPrefs = (preferences as Record<string, unknown> | null | undefined)?.[
    'posting:default:quote_policy'
  ];
  return asPolicy(fromPrefs) ?? asPolicy(accountSource?.quotePolicy);
}

interface QuoteParamsInput {
  supported: boolean;
  /** Post being quoted, if this is a quote post. */
  quotedStatusId?: string;
  choice: QuotePolicyChoice;
  visibility: string;
}

/**
 * Create-status fields for quoting: `quotedStatusId` for a quote post, and
 * `quoteApprovalPolicy` when the author picked one. Both are left out on servers
 * without quote support, and the policy is left out for private and direct posts,
 * which the server always sets to "nobody".
 */
export function quoteParams({
  supported,
  quotedStatusId,
  choice,
  visibility,
}: QuoteParamsInput): { quotedStatusId?: string; quoteApprovalPolicy?: QuotePolicy } {
  if (!supported) return {};
  const params: { quotedStatusId?: string; quoteApprovalPolicy?: QuotePolicy } = {};
  if (quotedStatusId) params.quotedStatusId = quotedStatusId;
  const policyApplies = visibility !== 'private' && visibility !== 'direct';
  if (choice !== 'default' && policyApplies) params.quoteApprovalPolicy = choice;
  return params;
}

/** Quoting a followers-only post limits the new post to followers (or direct). */
export function quoteVisibilityFloor(
  quoted: Pick<mastodon.v1.Status, 'visibility'> | undefined,
): 'private' | undefined {
  return quoted?.visibility === 'private' ? 'private' : undefined;
}

const QUOTE_PLACEHOLDERS: Partial<Record<QuoteState, string>> = {
  pending: 'Quote awaiting approval from the quoted post’s author.',
  rejected: 'The quoted post’s author declined this quote.',
  revoked: 'The quoted post’s author withdrew approval of this quote.',
  deleted: 'The quoted post was deleted.',
  unauthorized: 'The quoted post is not visible to you.',
  blocked_account: 'Quote hidden: you blocked the quoted account.',
  blocked_domain: 'Quote hidden: you blocked the quoted account’s server.',
  muted_account: 'Quote hidden: you muted the quoted account.',
};

/** Notice shown in place of a quote that is not displayable; null for an accepted quote. */
export function quotePlaceholder(state: string): string | null {
  if (state === 'accepted') return null;
  return QUOTE_PLACEHOLDERS[state as QuoteState] ?? 'The quoted post is unavailable.';
}

export type QuoteView =
  | { kind: 'post'; post: mastodon.v1.Status }
  | { kind: 'link'; id: string }
  | { kind: 'notice'; text: string };

/**
 * What to draw for `status.quote`: the quoted post when the quote is accepted and
 * embedded, a link when only its id came back, a notice for any other state, and
 * nothing for servers that send a quote without a state.
 */
export function quoteView(quote: mastodon.v1.Status['quote']): QuoteView | null {
  if (!quote) return null;
  const quoted = 'quotedStatus' in quote ? quote.quotedStatus : undefined;
  if (typeof quote.state !== 'string') return quoted ? { kind: 'post', post: quoted } : null;
  const notice = quotePlaceholder(quote.state);
  if (notice) return { kind: 'notice', text: notice };
  if (quoted) return { kind: 'post', post: quoted };
  const id = 'quotedStatusId' in quote ? quote.quotedStatusId : undefined;
  return id ? { kind: 'link', id } : null;
}
