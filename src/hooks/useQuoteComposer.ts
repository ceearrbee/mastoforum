import { useState } from 'react';
import type { mastodon } from 'masto';
import { supportsQuotes } from '../utils/instanceConfig';
import { useCurrentUser, useDefaultQuotePolicy } from '../utils/queries';
import {
  quoteAvailability,
  quoteParams,
  type QuotePolicyChoice,
} from '../utils/quotes';

/**
 * Quote state for a post form: whether the server offers quotes (Mastodon 4.5+),
 * the author's "who can quote this" choice, and the create-status fields it adds.
 * `quoted` is the post being quoted, when this form writes a quote post.
 */
export function useQuoteComposer(quoted: mastodon.v1.Status | undefined) {
  const supported = supportsQuotes();
  const ownAccountId = useCurrentUser(supported).data?.id;
  const serverDefault = useDefaultQuotePolicy(supported);
  const [choice, setChoice] = useState<QuotePolicyChoice>('default');

  return {
    supported,
    serverDefault,
    choice,
    setChoice,
    /** How the quoted post's author treats this quote; null when nothing is quoted. */
    availability: quoted ? quoteAvailability(quoted, { supported, ownAccountId }) : null,
    /** Fields to merge into the create-status params for a post with this visibility. */
    paramsFor(visibility: string) {
      if (quoted && !supported) throw new Error('This server does not support quote posts.');
      return quoteParams({ supported, quotedStatusId: quoted?.id, choice, visibility });
    },
  };
}
