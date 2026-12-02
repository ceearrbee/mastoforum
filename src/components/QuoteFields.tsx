import { InlineNotification, Select, SelectItem } from '@carbon/react';
import type { mastodon } from 'masto';
import QuoteContext from './QuoteContext';
import {
  QUOTE_POLICY_LABEL,
  type QuoteAvailability,
  type QuotePolicy,
  type QuotePolicyChoice,
} from '../utils/quotes';

interface PreviewProps {
  quoted: mastodon.v1.Status;
  /** How the server expects the author to treat this quote; null before it is known. */
  availability: QuoteAvailability | null;
}

/** The post being quoted, with a note when the author reviews quotes or the server is unsure. */
export function QuotedPostPreview({ quoted, availability }: PreviewProps) {
  return (
    <div>
      <QuoteContext post={quoted} isQuote hideJump />
      {availability?.kind === 'manual' && (
        <InlineNotification
          kind="info"
          title="Needs approval"
          subtitle="The author reviews quotes. Yours stays pending until they approve it."
          lowContrast
          hideCloseButton
        />
      )}
      {availability?.kind === 'allowed' && availability.note && (
        <InlineNotification
          kind="warning"
          title="Quote may be declined"
          subtitle={availability.note}
          lowContrast
          hideCloseButton
        />
      )}
    </div>
  );
}

interface PolicyProps {
  id: string;
  value: QuotePolicyChoice;
  onChange: (value: QuotePolicyChoice) => void;
  /** The account's own default, when the server reports it. */
  serverDefault: QuotePolicy | null;
  /** Followers-only and direct posts are always quotable by their author alone. */
  visibility: string;
  disabled: boolean;
  className?: string;
  hintClassName?: string;
}

/** "Who can quote this post": the server default, or one of the three policies. */
export function QuotePolicySelect({
  id,
  value,
  onChange,
  serverDefault,
  visibility,
  disabled,
  className,
  hintClassName,
}: PolicyProps) {
  const fixed = visibility === 'private' || visibility === 'direct';
  return (
    <div className={className}>
      <Select
        id={id}
        labelText="Who can quote this post"
        value={value}
        onChange={(e) => onChange(e.target.value as QuotePolicyChoice)}
        disabled={disabled || fixed}
      >
        <SelectItem
          value="default"
          text={`Server default${serverDefault ? ` (${QUOTE_POLICY_LABEL[serverDefault]})` : ''}`}
        />
        <SelectItem value="public" text={QUOTE_POLICY_LABEL.public} />
        <SelectItem value="followers" text={QUOTE_POLICY_LABEL.followers} />
        <SelectItem value="nobody" text={QUOTE_POLICY_LABEL.nobody} />
      </Select>
      {fixed && <p className={hintClassName}>Only you can quote followers-only and direct posts.</p>}
    </div>
  );
}
