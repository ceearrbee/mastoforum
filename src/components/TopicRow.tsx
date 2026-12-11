import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Tag } from '@carbon/react';
import { Attachment, ChevronDown, ChevronRight, ChevronUp, Image } from '@carbon/icons-react';
import type { mastodon } from 'masto';
import AvatarChip from './AvatarChip';
import EmojiText from './EmojiText';
import MediaList, { isMediaCondensed } from './MediaList';
import SanitizedHtml from './SanitizedHtml';
import TagPill from './TagPill';
import VisuallyHidden from './VisuallyHidden';
import { isPostCollapsed, togglePostCollapse, useCollapseMap } from '../utils/collapsedPosts';
import { stripHtml } from '../utils/sanitize';
import { useThreadReadMap } from '../utils/readState';
import {
  boosterOf,
  displayNameOf,
  displayStatus,
  filterVerdict,
  statusTitle,
} from '../utils/status';
import { langAttribute } from '../utils/language';
import { relativeTime } from '../utils/time';
import styles from './TopicRow.module.css';

export type TopicDetail = 'titles' | 'expanded' | 'full';

/**
 * Posts with more stripped text than this get the clamped preview and "Show
 * more" even in full detail. The clamp is CSS, so find-in-page still reaches
 * the whole body.
 */
export const LONG_POST_CHARS = 1200;

interface Props {
  post: mastodon.v1.Status;
  hideTag?: string;
  /** Heading level for the topic title, so callers keep the page hierarchy correct. */
  headingLevel?: 2 | 3 | 4;
  /** How much of the post to show inline: titles only, clamped expanded preview, or full post. */
  detail?: TopicDetail;
  /** Show the whole post body inline instead of just the title preview. */
  expanded?: boolean;
  /** Whether inline media attachments are shown immediately when the body is open. */
  showMedia?: boolean;
  /** Style tabletop blocks in the expanded body (see the `tabletopTools` setting). */
  enhanceTabletop?: boolean;
  /** Newest reply already in the thread cache; Mastodon has no last-reply field. */
  lastReply?: mastodon.v1.Status;
  /** Newer than the user's read marker; shows a "New" tag. */
  unread?: boolean;
}

export default function TopicRow({
  post,
  hideTag,
  headingLevel = 3,
  detail,
  expanded = false,
  showMedia = true,
  enhanceTabletop = false,
  lastReply,
  unread = false,
}: Props) {
  // A boost wraps the original status; display the original everywhere.
  const display = displayStatus(post);
  const booster = boosterOf(post);
  const author = displayNameOf(display.account);
  // A `warn` filter match shows its filter title and starts collapsed; `hide` drops the row.
  const filter = filterVerdict(post);
  const title = filter ? `Filtered: ${filter.title}` : statusTitle(display);
  const tags = display.tags.filter((t) => !hideTag || t.name.toLowerCase() !== hideTag.toLowerCase());
  const readMap = useThreadReadMap();
  const resolvedDetail: TopicDetail = detail ?? (expanded ? 'full' : 'titles');
  const defaultExpanded = resolvedDetail !== 'titles' && !filter;
  const clampedMode = resolvedDetail === 'expanded';
  // The `detail`/`expanded` prop is only the default; a per-post override wins, so any
  // single row can be collapsed (or opened) without changing the whole list.
  const collapseMap = useCollapseMap();
  const collapsed = isPostCollapsed(collapseMap, post.id, !defaultExpanded);
  const hasContent = Boolean(display.content);
  const hasMedia = Boolean(display.mediaAttachments && display.mediaAttachments.length > 0);
  // A very long post in full detail gets the clamped disclosure treatment too.
  const autoClamp = useMemo(
    () => resolvedDetail === 'full' && stripHtml(displayStatus(post).content).length > LONG_POST_CHARS,
    [resolvedDetail, post],
  );
  const hasExpandable = hasContent || hasMedia;
  const showBody = !collapsed && hasExpandable;
  const seen = readMap[display.id];
  const newReplies = seen ? Math.max(0, display.repliesCount - seen.seenReplies) : 0;
  const Heading = `h${headingLevel}` as const;
  if (filter?.action === 'hide') return null;

  // Semantic card: the link sits only on the title; a CSS `::after` overlay makes
  // the whole card clickable without nesting other links (e.g. TagPill) inside an
  // anchor, which would be invalid HTML.
  return (
    <article className={styles.row}>
      <AvatarChip account={display.account} size="md" />
      <div className={styles.body}>
        {unread && (
          <Tag type="blue" size="sm" className={styles.newTopic}>
            New
          </Tag>
        )}
        {booster && (
          <p className={styles.boostedBy}>
            🔁 <EmojiText text={`${displayNameOf(booster)} boosted`} emojis={booster.emojis} />
          </p>
        )}
        <Heading className={styles.title}>
          <Link
            to={`/thread/${encodeURIComponent(display.id)}`}
            state={hideTag ? { fromBoard: hideTag } : undefined}
            className={styles.titleLink}
          >
            {title}
          </Link>
        </Heading>
        <p className={styles.byline}>
          <span>
            <EmojiText text={author} emojis={display.account.emojis} />
          </span>
          <span aria-hidden="true">·</span>
          <span>@{display.account.acct}</span>
          <span aria-hidden="true">·</span>
          <time dateTime={display.createdAt}>{relativeTime(display.createdAt)}</time>
          {hasExpandable && (
            <button
              type="button"
              className={styles.collapseToggle}
              aria-expanded={showBody}
              aria-controls={`topic-body-${display.id}`}
              title={showBody ? 'Collapse post' : 'Expand post'}
              onClick={() => togglePostCollapse(post.id, !defaultExpanded)}
            >
              {showBody ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              <VisuallyHidden>{showBody ? 'Collapse post' : 'Expand post'}</VisuallyHidden>
            </button>
          )}
        </p>
        {showBody && (
          <TopicBody
            key={`${clampedMode || autoClamp ? 'clamped' : 'full'}-${showMedia ? 'media' : 'nomedia'}`}
            bodyId={`topic-body-${display.id}`}
            display={display}
            hasContent={hasContent}
            hasMedia={hasMedia}
            clampedMode={clampedMode || autoClamp}
            showMedia={showMedia}
            enhanceTabletop={enhanceTabletop}
          />
        )}
        {tags.length > 0 && (
          <div className={styles.tags}>
            {tags.slice(0, 4).map((tag) => (
              <TagPill key={tag.name} name={tag.name} />
            ))}
          </div>
        )}
      </div>
      <div className={styles.replies}>
        <span className={styles.repliesCount}>{display.repliesCount}</span>
        <span className={styles.repliesLabel}>Replies</span>
        {newReplies > 0 && (
          <Tag type="green" size="sm" className={styles.newBadge}>
            <span aria-hidden="true">+{newReplies} new</span>
            <VisuallyHidden>{`${newReplies} new ${newReplies === 1 ? 'reply' : 'replies'}`}</VisuallyHidden>
          </Tag>
        )}
        {(lastReply || display.repliesCount === 0) && (
          <p className={styles.lastActivity} title="Last seen activity">
            <VisuallyHidden>Last seen activity: </VisuallyHidden>
            {lastReply ? (
              <>
                <EmojiText text={displayNameOf(lastReply.account)} emojis={lastReply.account.emojis} />
                <span aria-hidden="true"> · </span>
                <time dateTime={lastReply.createdAt}>{relativeTime(lastReply.createdAt)}</time>
              </>
            ) : (
              'no replies yet'
            )}
          </p>
        )}
      </div>
    </article>
  );
}

function mediaSummaryLabel(media: readonly mastodon.v1.MediaAttachment[]): string {
  const count = media.length;
  if (media.every((m) => m.type === 'image')) {
    return count === 1 ? 'Show image' : `Show ${count} images`;
  }
  if (media.every((m) => m.type === 'video')) {
    return count === 1 ? 'Show video' : `Show ${count} videos`;
  }
  if (media.every((m) => m.type === 'gifv')) {
    return count === 1 ? 'Show GIF' : `Show ${count} GIFs`;
  }
  if (media.every((m) => m.type === 'audio')) {
    return count === 1 ? 'Show audio' : `Show ${count} audio clips`;
  }
  return count === 1 ? 'Show media' : `Show ${count} media items`;
}

interface TopicBodyProps {
  bodyId: string;
  display: mastodon.v1.Status;
  hasContent: boolean;
  hasMedia: boolean;
  clampedMode: boolean;
  showMedia: boolean;
  enhanceTabletop: boolean;
}

function TopicBody({
  bodyId,
  display,
  hasContent,
  hasMedia,
  clampedMode,
  showMedia,
  enhanceTabletop,
}: TopicBodyProps) {
  const [showFull, setShowFull] = useState(false);
  const [mediaRevealed, setMediaRevealed] = useState(false);
  const [bodyOverflows, setBodyOverflows] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  const isClamped = clampedMode && !showFull;
  const renderMedia = hasMedia && (showMedia || mediaRevealed);
  const mediaCondensed = clampedMode && renderMedia && isMediaCondensed(display.mediaAttachments);

  useEffect(() => {
    if (!isClamped || !hasContent) return;
    const el = bodyRef.current;
    if (!el) return;

    const measure = () => {
      setBodyOverflows(el.scrollHeight > el.clientHeight + 2);
    };

    const frame = requestAnimationFrame(measure);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(el);

    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [isClamped, hasContent, display.content]);

  const effectiveBodyOverflows = clampedMode && hasContent ? bodyOverflows : false;
  const canToggleFull = clampedMode && (showFull || effectiveBodyOverflows || mediaCondensed);

  return (
    <div id={bodyId} className={styles.expandedContent}>
      {hasContent && (
        <div
          ref={bodyRef}
          className={[
            styles.bodyWrap,
            isClamped ? styles.bodyClamped : null,
            isClamped && effectiveBodyOverflows ? styles.bodyOverflowing : null,
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <SanitizedHtml
            className={`${styles.expandedBody} post-content`}
            html={display.content}
            lang={langAttribute(display.language)}
            emojis={display.emojis}
            enhanceTabletop={enhanceTabletop}
          />
        </div>
      )}
      {hasMedia &&
        (renderMedia ? (
          <div className={styles.media}>
            <MediaList media={display.mediaAttachments} compact={isClamped} />
          </div>
        ) : (
          <button
            type="button"
            className={styles.mediaRevealButton}
            aria-expanded={false}
            onClick={() => setMediaRevealed(true)}
          >
            {display.mediaAttachments.every((m) => m.type === 'image') ? (
              <Image size={14} aria-hidden="true" />
            ) : (
              <Attachment size={14} aria-hidden="true" />
            )}
            <span>{mediaSummaryLabel(display.mediaAttachments)}</span>
          </button>
        ))}
      {(canToggleFull || (!showMedia && mediaRevealed)) && (
        <div className={styles.bodyActions}>
          {canToggleFull && (
            <button
              type="button"
              className={styles.showMoreButton}
              aria-expanded={showFull}
              aria-controls={bodyId}
              onClick={() => setShowFull((v) => !v)}
            >
              {showFull ? 'Show less' : 'Show more'}
              {showFull ? (
                <ChevronUp size={14} aria-hidden="true" />
              ) : (
                <ChevronDown size={14} aria-hidden="true" />
              )}
            </button>
          )}
          {!showMedia && mediaRevealed && (
            <button
              type="button"
              className={styles.showMoreButton}
              aria-expanded={true}
              onClick={() => setMediaRevealed(false)}
            >
              Hide media
            </button>
          )}
        </div>
      )}
    </div>
  );
}
