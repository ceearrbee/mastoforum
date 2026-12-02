import { useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type Ref } from 'react';
import { Button } from '@carbon/react';
import {
  Bookmark,
  BookmarkFilled,
  ChatLaunch,
  ChevronDown,
  ChevronRight,
  DataShare,
  Favorite,
  FavoriteFilled,
  Launch,
  Locked,
  Repeat,
  Translate,
  WarningAlt,
} from '@carbon/icons-react';
import type { mastodon } from 'masto';
import AccountInfoPopover from './AccountInfoPopover';
import AvatarChip from './AvatarChip';
import EditHistoryModal from './EditHistoryModal';
import EmojiText from './EmojiText';
import MediaList from './MediaList';
import PollRenderer from './PollRenderer';
import PostActionsMenu from './PostActionsMenu';
import QuoteButton from './QuoteButton';
import QuoteContext, { QuoteNotice } from './QuoteContext';
import SanitizedHtml from './SanitizedHtml';
import SignInButton from './SignInButton';
import VisuallyHidden from './VisuallyHidden';
import { useSettings } from '../context/SettingsContext';
import { useTranslation } from '../hooks/api/useTranslation';
import { signInTo } from '../utils/access';
import { supportsQuotes } from '../utils/instanceConfig';
import { langAttribute, languageName, normalizeLanguage } from '../utils/language';
import { quoteAvailability, quoteView } from '../utils/quotes';
import { useServerPreferences } from '../utils/queries';
import { isPostCollapsed, togglePostCollapse, useCollapseMap } from '../utils/collapsedPosts';
import { hasDiceRoll } from '../utils/ttrpg/render';
import {
  boosterOf,
  displayNameOf,
  displayStatus,
  filterVerdict,
  originLink,
  previewText,
} from '../utils/status';
import styles from './PostCard.module.css';

export type StatusAction =
  | 'favourite'
  | 'unfavourite'
  | 'bookmark'
  | 'unbookmark'
  | 'reblog'
  | 'unreblog';

interface Props {
  post: mastodon.v1.Status;
  index: number;
  depth?: number;
  quoteOf?: mastodon.v1.Status;
  ownAccountId?: string;
  onAction: (postId: string, action: StatusAction) => void;
  /** `quote` is the text the reader selected inside this post's body, if any. */
  onReplyClick?: (post: mastodon.v1.Status, quote?: string) => void;
  onEditClick?: (post: mastodon.v1.Status) => void;
  onDeleteClick?: (post: mastodon.v1.Status) => void;
  /** Opens the composer with this post quoted; the button shows only where the server allows it. */
  onQuoteClick?: (post: mastodon.v1.Status) => void;
  /** A visitor without an account: no reactions or account menus, a sign-in prompt instead. */
  readOnly?: boolean;
  /** Forwarded to the post's <article> so callers can focus/scroll it directly. */
  ref?: Ref<HTMLElement>;
  /** tabindex for the <article>; -1 makes it programmatically focusable for keyboard nav. */
  tabIndex?: number;
  /** Briefly highlights the card (e.g. the first unread reply). */
  highlighted?: boolean;
  /** Render collapsed unless the reader has an override for this post. */
  defaultCollapsed?: boolean;
  /** Replies folded away under this post (tree view), noted while collapsed. */
  hiddenReplies?: number;
}

/** Length of the one-line teaser shown in place of a collapsed post's body. */
const COLLAPSED_PREVIEW_CHARS = 140;

function clampDepth(depth: number): number {
  if (depth <= 0) return 0;
  return Math.min(6, depth);
}

/** Accessible name for a count-only button, e.g. "Like (17)"; pressed state comes from aria-pressed. */
function countLabel(verb: string, count: number): string {
  return count > 0 ? `${verb} (${count})` : verb;
}

/** Selected text inside the body of the card holding `from`, clipped to that body. */
function selectionInBody(from: Element): string {
  const root = from.closest('article');
  const sel = window.getSelection();
  if (!root || !sel || sel.isCollapsed || sel.rangeCount === 0) return '';
  const body = Array.from(root.querySelectorAll('.post-content')).find(
    (el) => el.closest('article') === root,
  );
  const range = sel.getRangeAt(0);
  if (!body || !range.intersectsNode(body)) return '';
  // Chromium ends a triple-click selection outside the body, so clip both ends to it.
  const clipped = range.cloneRange();
  if (!body.contains(clipped.startContainer)) clipped.setStart(body, 0);
  if (!body.contains(clipped.endContainer)) clipped.setEnd(body, body.childNodes.length);
  return clipped.toString().trim();
}

/** "Translated from German by DeepL", leaving out whatever the server did not report. */
function translationNote({ detectedLanguageSource, provider }: mastodon.v1.Translation): string {
  const source = detectedLanguageSource
    ? languageName(normalizeLanguage(detectedLanguageSource) ?? detectedLanguageSource)
    : '';
  return ['Translated', source && `from ${source}`, provider && `by ${provider}`]
    .filter(Boolean)
    .join(' ');
}

function postUrl(post: mastodon.v1.Status): string {
  return `#post-${post.id}`;
}

export default function PostCard({
  post,
  index,
  depth = 0,
  quoteOf,
  ownAccountId,
  onAction,
  onReplyClick,
  onEditClick,
  onDeleteClick,
  onQuoteClick,
  readOnly = false,
  ref,
  tabIndex,
  highlighted,
  defaultCollapsed = false,
  hiddenReplies = 0,
}: Props) {
  const { settings } = useSettings();
  const expandSpoilers = useServerPreferences().data?.['reading:expand:spoilers'] ?? false;
  // Pressing Reply can collapse the selection, so it is read on pointerdown first.
  const pendingQuote = useRef<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const collapseMap = useCollapseMap();
  const indent = clampDepth(depth);
  // A `warn` filter match starts collapsed behind its filter title; `hide` drops the card.
  const filter = filterVerdict(post);
  const startCollapsed = defaultCollapsed || filter?.action === 'warn';
  const collapsed = isPostCollapsed(collapseMap, post.id, startCollapsed);
  // Collapsing swaps the card's layout, which remounts the toggle. Remember that
  // the user just used it, then put focus back on the new instance.
  const toggleRef = useRef<HTMLButtonElement>(null);
  const refocusToggle = useRef(false);
  const toggleCollapse = () => {
    refocusToggle.current = true;
    togglePostCollapse(post.id, startCollapsed);
  };
  useLayoutEffect(() => {
    if (!refocusToggle.current) return;
    refocusToggle.current = false;
    toggleRef.current?.focus();
  }, [collapsed]);
  const className = [
    styles.card,
    collapsed ? styles.collapsed : null,
    indent > 0 ? styles[`indent-${indent}`] : null,
    highlighted ? styles.unreadHighlight : null,
  ]
    .filter(Boolean)
    .join(' ');
  // When the status is a boost, render the original status everywhere and keep
  // the booster's identity only for the attribution strip.
  const booster = boosterOf(post);
  const display = displayStatus(post);
  const origin = originLink(display);
  const isOwn = !!ownAccountId && display.account.id === ownAccountId;
  const edited = display.editedAt && display.editedAt !== display.createdAt;
  const isWhisper = display.visibility === 'direct';
  const translation = useTranslation(display);
  const { active } = translation;
  const bodyHtml = active ? active.content : display.content;
  const bodyLang = langAttribute(active ? translation.targetLanguage : display.language);
  const hasRoll = hasDiceRoll(display.content);
  const rollEdited = edited && hasRoll;
  const embeddedQuote = quoteView(display.quote);
  const quoteButton = onQuoteClick && !readOnly
    ? quoteAvailability(display, { supported: supportsQuotes(), ownAccountId })
    : null;
  // Tell the reader what they're hiding, so a collapsed post isn't a black box.
  const hiddenNote = [
    display.mediaAttachments.length > 0
      ? `${display.mediaAttachments.length} attachment${display.mediaAttachments.length > 1 ? 's' : ''}`
      : null,
    display.poll ? 'poll' : null,
    hiddenReplies > 0 ? `${hiddenReplies} ${hiddenReplies === 1 ? 'reply' : 'replies'}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const body = (
    <SanitizedHtml
      className={`${styles.body} post-content`}
      html={bodyHtml}
      lang={bodyLang}
      emojis={display.emojis}
      enhanceTabletop={settings.tabletopTools}
    />
  );

  // One toggle for both states; its accessible name stays fixed and
  // aria-expanded carries the state.
  const collapseToggle = (
    <button
      ref={toggleRef}
      type="button"
      className={styles.collapseToggle}
      aria-expanded={!collapsed}
      aria-controls={`post-body-${display.id}`}
      title={collapsed ? 'Expand post' : 'Collapse post'}
      onClick={toggleCollapse}
    >
      {collapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
      <VisuallyHidden>Toggle post</VisuallyHidden>
    </button>
  );

  if (filter?.action === 'hide') return null;

  return (
    <article id={`post-${display.id}`} className={className} ref={ref} tabIndex={tabIndex}>
      {booster && (
        <div className={styles.boostBanner}>
          <AccountInfoPopover account={booster}>
            <span className={styles.boostedBy}>
              <Repeat size={14} />
              <EmojiText
                text={`${displayNameOf(booster)} boosted`}
                emojis={booster.emojis}
              />
            </span>
          </AccountInfoPopover>
        </div>
      )}

      {collapsed ? (
        <div className={styles.collapsedRow}>
          {collapseToggle}
          <AccountInfoPopover account={display.account}>
            <AvatarChip account={display.account} size="sm" />
            <span className={styles.collapsedAuthor}>
              <EmojiText
                text={displayNameOf(display.account)}
                emojis={display.account.emojis}
              />
            </span>
          </AccountInfoPopover>
          <button
            type="button"
            className={styles.collapsedSummary}
            id={`post-body-${display.id}`}
            onClick={toggleCollapse}
            // Mouse shortcut only: the toggle button is the keyboard stop.
            tabIndex={-1}
            title="Expand post"
          >
            <span className={styles.collapsedText}>
              {filter
                ? `Filtered: ${filter.title}`
                : display.spoilerText || previewText(display, COLLAPSED_PREVIEW_CHARS) || 'Empty post'}
            </span>
            {hiddenNote && <span className={styles.collapsedNote}>{hiddenNote}</span>}
          </button>
          <span className={styles.collapsedIndex}>#{index + 1}</span>
        </div>
      ) : (
        <div className={styles.postGrid}>
          <aside className={styles.profilePane}>
            <AccountInfoPopover
              account={display.account}
              className={styles.profilePopover}
              triggerClassName={styles.profileTrigger}
            >
              <div className={styles.profileTriggerContent}>
                <AvatarChip account={display.account} size="lg" />
                <div className={styles.profileIdentity}>
                  <span className={styles.author}>
                    <EmojiText
                      text={displayNameOf(display.account)}
                      emojis={display.account.emojis}
                    />
                  </span>
                  <span className={styles.acct}>@{display.account.acct}</span>
                </div>
              </div>
            </AccountInfoPopover>
          </aside>

          <div className={styles.messagePane} id={`post-body-${display.id}`}>
            <header className={styles.messageHeader}>
              <div className={styles.messageHeaderLeft}>
                {collapseToggle}
                <a href={postUrl(display)} className={styles.timeLink}>
                  <time dateTime={display.createdAt}>{new Date(display.createdAt).toLocaleString()}</time>
                </a>
                {isWhisper && (
                  <span
                    className={styles.whisperBadge}
                    title="Secret whisper: visible only to mentioned accounts in this thread"
                  >
                    <Locked size={12} /> Whisper
                  </span>
                )}
              </div>
              <div className={styles.metaRow}>
                <span>#{index + 1}</span>
                {origin && (
                  <a
                    className={styles.originLink}
                    href={origin.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Open on ${origin.host}`}
                  >
                    <Launch size={12} aria-hidden="true" />
                    <VisuallyHidden>Open on {origin.host}</VisuallyHidden>
                  </a>
                )}
                {rollEdited ? (
                  <button
                    type="button"
                    className={styles.rollEditedTag}
                    onClick={() => setHistoryOpen(true)}
                    title="This post contains a dice roll and was edited after posting. Click to view edit history."
                  >
                    <WarningAlt size={12} className={styles.rollEditedIcon} /> roll edited
                  </button>
                ) : edited ? (
                  <button
                    type="button"
                    className={styles.editedTag}
                    onClick={() => setHistoryOpen(true)}
                    title="View edit history"
                  >
                    edited
                  </button>
                ) : null}
                <PostActionsMenu
                  post={display}
                  isOwn={isOwn}
                  readOnly={readOnly}
                  onEditClick={onEditClick}
                  onDeleteClick={onDeleteClick}
                />
              </div>
            </header>

            <div className={styles.bodyRegion}>
              {quoteOf && <QuoteContext post={quoteOf} />}
              {embeddedQuote?.kind === 'post' && <QuoteContext post={embeddedQuote.post} isQuote />}
              {embeddedQuote && embeddedQuote.kind !== 'post' && <QuoteNotice view={embeddedQuote} />}

              {display.spoilerText ? (
                <details className={styles.spoiler} open={expandSpoilers || undefined}>
                  <summary lang={langAttribute(display.language)}>{display.spoilerText}</summary>
                  {body}
                </details>
              ) : (
                body
              )}

              {active && (
                <p className={styles.translationNote}>{translationNote(active)}</p>
              )}
              {translation.error && (
                <p className={styles.translationError} role="alert">
                  {translation.error}
                </p>
              )}

              {display.poll && <PollRenderer poll={display.poll} statusId={display.id} />}

              {display.mediaAttachments.length > 0 && <MediaList media={display.mediaAttachments} />}

              <div className={styles.actions}>
                {readOnly ? (
                  <span className={styles.guestStats}>
                    {display.favouritesCount} likes · {display.reblogsCount} boosts
                  </span>
                ) : (
                  <>
                    <Button
                      kind="ghost"
                      size="sm"
                      renderIcon={display.favourited ? FavoriteFilled : Favorite}
                      onClick={() => onAction(display.id, display.favourited ? 'unfavourite' : 'favourite')}
                      className={display.favourited ? styles['actionActive--favourite'] : undefined}
                      aria-pressed={!!display.favourited}
                      aria-label={countLabel('Like', display.favouritesCount)}
                    >
                      {display.favouritesCount || 'Like'}
                    </Button>
                    <Button
                      kind="ghost"
                      size="sm"
                      renderIcon={DataShare}
                      onClick={() => onAction(display.id, display.reblogged ? 'unreblog' : 'reblog')}
                      className={display.reblogged ? styles['actionActive--reblog'] : undefined}
                      aria-pressed={!!display.reblogged}
                      aria-label={countLabel('Boost', display.reblogsCount)}
                    >
                      {display.reblogsCount || 'Boost'}
                    </Button>
                    <Button
                      kind="ghost"
                      size="sm"
                      renderIcon={display.bookmarked ? BookmarkFilled : Bookmark}
                      onClick={() => onAction(display.id, display.bookmarked ? 'unbookmark' : 'bookmark')}
                      className={display.bookmarked ? styles['actionActive--bookmark'] : undefined}
                      aria-pressed={!!display.bookmarked}
                    >
                      Save
                      {display.bookmarked && <VisuallyHidden>(saved)</VisuallyHidden>}
                    </Button>
                    {translation.available && (
                      <Button
                        kind="ghost"
                        size="sm"
                        renderIcon={Translate}
                        onClick={translation.toggle}
                        disabled={translation.pending}
                      >
                        {active
                          ? 'Show original'
                          : translation.pending
                            ? 'Translating…'
                            : 'Translate'}
                      </Button>
                    )}
                  </>
                )}
                <span className={styles.spacer} />
                {readOnly && <SignInButton label={signInTo('reply')} />}
                {quoteButton && quoteButton.kind !== 'unsupported' && (
                  <QuoteButton availability={quoteButton} onClick={() => onQuoteClick?.(display)} />
                )}
                {onReplyClick && (
                  <Button
                    kind="ghost"
                    size="sm"
                    renderIcon={ChatLaunch}
                    onPointerDown={(e: PointerEvent<HTMLElement>) => {
                      if (e.button === 0) pendingQuote.current = selectionInBody(e.currentTarget);
                    }}
                    onPointerLeave={() => (pendingQuote.current = null)}
                    onPointerCancel={() => (pendingQuote.current = null)}
                    onBlur={() => (pendingQuote.current = null)}
                    onClick={(e: MouseEvent<HTMLElement>) => {
                      const quote = pendingQuote.current ?? selectionInBody(e.currentTarget);
                      pendingQuote.current = null;
                      onReplyClick(display, quote || undefined);
                    }}
                  >
                    Reply
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {edited && (
        <EditHistoryModal
          statusId={display.id}
          open={historyOpen}
          onClose={() => setHistoryOpen(false)}
        />
      )}
    </article>
  );
}
