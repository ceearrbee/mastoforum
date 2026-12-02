import { useEffect, useId, useState } from 'react';
import {
  Button,
  InlineLoading,
  InlineNotification,
  Select,
  SelectItem,
  TextInput,
  Toggle,
} from '@carbon/react';
import { Attachment, Close } from '@carbon/icons-react';
import type { mastodon } from 'masto';
import { useSettings, type VisibilityType } from '../context/SettingsContext';
import { clearDraft, getDraft, newTopicDraftKey, quoteDraftKey, saveDraft } from '../utils/drafts';
import { errorMessage } from '../utils/apiErrors';
import { stripHtml, truncate } from '../utils/sanitize';
import { graphemeLength } from '../utils/text';
import { getMaxCharacters, supportsLocalOnly } from '../utils/instanceConfig';
import { isPollValid } from '../utils/poll';
import { useDefaultLanguage, useDefaultVisibility, useServerPreferences } from '../utils/queries';
import { quoteVisibilityFloor } from '../utils/quotes';
import { stricterVisibility } from '../utils/composeStatus';
import { mb, useAttachments } from '../hooks/useAttachments';
import { usePostStatus } from '../hooks/usePostStatus';
import { useQuoteComposer } from '../hooks/useQuoteComposer';
import { estimateResolvedContent, hasPendingRolls } from '../utils/ttrpg/format';
import CharCounter from './CharCounter';
import { QuotedPostPreview, QuotePolicySelect } from './QuoteFields';
import LanguageSelect from './LanguageSelect';
import ComposerEditor from './ComposerEditor';
import FocalPointPicker from './FocalPointPicker';
import type { WritingMode } from './TabletopToolbar';
import PollComposer, { type PollDraft } from './PollComposer';
import ScheduleField from './ScheduleField';
import styles from './ReplyEditor.module.css';

type ComposerVisibility = VisibilityType | 'local';

interface ReplyProps {
  kind?: 'reply';
  /** The root status id of the thread. */
  threadId: string;
  /** Visibility of the thread root; replies never start out looser than it. */
  rootVisibility?: mastodon.v1.StatusVisibility;
  /** When set, the reply targets this specific post (not the root). */
  replyTo?: mastodon.v1.Status | null;
  /** Text the reader selected in `replyTo`; quoted in place of the whole post. */
  quote?: string;
  onClearReplyTo?: () => void;
}

interface NewTopicProps {
  kind: 'new-topic';
  /** Board the topic starts in; its hashtag seeds an empty editor. */
  tag: string;
  /** Post being quoted; the new topic is then a quote post (Mastodon 4.5+). */
  quoted?: mastodon.v1.Status;
  /** Called with the created status (a scheduled post has none). */
  onPosted: (status: mastodon.v1.Status | null) => void;
  onCancel: () => void;
  /** Reports whether the editor holds attachments or a poll, which drafts do not keep. */
  onMediaChange?: (hasMedia: boolean) => void;
}

type Props = ReplyProps | NewTopicProps;

function buildQuotePrefill(target: mastodon.v1.Status, selection?: string): string {
  const handle = target.account.acct;
  const text = selection?.trim()
    ? truncate(selection.trim(), 1000)
    : truncate(stripHtml(target.content), 240);
  const quoted = text
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');
  return `@${handle}\n${quoted}\n\n`;
}

/** The post form for replies (inline in a thread) and new topics (in NewTopicModal). */
export default function ReplyEditor(props: Props) {
  const isTopic = props.kind === 'new-topic';
  const reply = isTopic ? null : props;
  const replyTo = reply?.replyTo ?? null;
  const quote = reply?.quote ?? '';
  const onClearReplyTo = reply?.onClearReplyTo;
  const quoted = isTopic ? props.quoted : undefined;
  let draftKey: string;
  if (!isTopic) draftKey = props.threadId;
  else if (quoted) draftKey = quoteDraftKey(props.tag, quoted.id);
  else draftKey = newTopicDraftKey(props.tag);
  const ids = useId();
  const { settings } = useSettings();
  const defaultVisibility = useDefaultVisibility();
  const defaultSensitive = useServerPreferences().data?.['posting:default:sensitive'] ?? false;
  // Hydrate from a saved draft for this thread or board, if any.
  const initialDraft = getDraft(draftKey);
  const topicSeed = isTopic ? `#${props.tag} ` : '';
  const [content, setContent] = useState(initialDraft?.content || topicSeed);
  const [startContent] = useState(content);
  const [spoilerText, setSpoilerText] = useState(initialDraft?.spoilerText ?? '');
  // The post this reply answers sets a visibility floor: never widen the audience.
  // Quoting a followers-only post limits the new post to followers.
  const parentVisibility =
    replyTo?.visibility ?? reply?.rootVisibility ?? quoteVisibilityFloor(quoted);
  const [visibility, setVisibility] = useState<ComposerVisibility>(() =>
    stricterVisibility(defaultVisibility, parentVisibility),
  );
  const [visibilityTouched, setVisibilityTouched] = useState(false);
  const [clampedFor, setClampedFor] = useState(parentVisibility);
  if (parentVisibility !== clampedFor) {
    setClampedFor(parentVisibility);
    setVisibility((v) => stricterVisibility(v, parentVisibility));
  }
  // Server preferences load after mount; follow them until the author picks a value.
  const [seededVisibility, setSeededVisibility] = useState(defaultVisibility);
  if (defaultVisibility !== seededVisibility) {
    setSeededVisibility(defaultVisibility);
    // Once the author has typed, a late preference may only narrow the audience.
    const next = stricterVisibility(defaultVisibility, parentVisibility);
    const narrows = visibility !== 'local' && stricterVisibility(next, visibility) === next;
    if (!visibilityTouched && (content === startContent || narrows)) setVisibility(next);
  }
  // null follows the default (which can load late) until the author picks a language.
  const defaultLang = useDefaultLanguage();
  const [languageChoice, setLanguageChoice] = useState<string | null>(null);
  const language = languageChoice ?? defaultLang ?? '';
  const quoting = useQuoteComposer(quoted);
  const [scheduledAt, setScheduledAt] = useState('');
  const [sensitive, setSensitive] = useState(defaultSensitive);
  const [sensitiveTouched, setSensitiveTouched] = useState(false);
  const [seededSensitive, setSeededSensitive] = useState(defaultSensitive);
  if (defaultSensitive !== seededSensitive) {
    setSeededSensitive(defaultSensitive);
    if (!sensitiveTouched) setSensitive(defaultSensitive);
  }
  const [poll, setPoll] = useState<PollDraft | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const {
    attachments,
    altMissing,
    fileInputRef,
    imageLimit,
    videoLimit,
    maxAttachments,
    onFilesPicked,
    removeAttachment,
    updateDescription,
    updateFocus,
    flagMissingAlt,
    reset: resetAttachments,
    anyUploading,
    readyAttachmentIds,
  } = useAttachments(() => setError(''));
  const [hadDraft, setHadDraft] = useState(!!initialDraft);
  const [mode, setMode] = useState<WritingMode>(initialDraft?.mode ?? 'prose');

  const hasMedia = attachments.length > 0 || poll !== null;
  const onMediaChange = isTopic ? props.onMediaChange : undefined;
  useEffect(() => {
    onMediaChange?.(hasMedia);
    return () => onMediaChange?.(false);
  }, [hasMedia, onMediaChange]);

  // Persist the draft as the user types (debounced via React batching).
  useEffect(() => {
    // The untouched hashtag seed is not worth a draft.
    saveDraft(draftKey, { content: content === topicSeed ? '' : content, spoilerText, mode });
  }, [draftKey, topicSeed, content, spoilerText, mode]);

  // Prefill a quoted block when the reply target changes. Done as
  // derived-state-during-render so each new target only prepends once.
  const [prefilledFor, setPrefilledFor] = useState<string | null>(null);
  const prefillKey = replyTo ? `${replyTo.id}\n${quote}` : null;
  // Replying again to the same post without a selection keeps the existing quote.
  const repeatWithoutQuote = !quote && !!prefilledFor?.startsWith(`${replyTo?.id}\n`);
  if (replyTo && prefillKey !== prefilledFor && !repeatWithoutQuote) {
    setPrefilledFor(prefillKey);
    setContent((prev) => `${buildQuotePrefill(replyTo, quote)}${prev}`);
  } else if (!replyTo && prefilledFor !== null) {
    setPrefilledFor(null);
  }

  const maxChars = getMaxCharacters();
  // With the tabletop tools on, a pending `/roll` expands when it's posted, so
  // budget for its longest possible result rather than the command text.
  const tabletop = settings.tabletopTools;
  const counted = tabletop ? estimateResolvedContent(content) : content;
  const remaining = maxChars - (graphemeLength(counted) + graphemeLength(spoilerText));
  const overLimit = remaining < 0;
  const pendingRolls = tabletop && hasPendingRolls(content);
  const pollOk = !poll || isPollValid(poll.options);
  const showLocalVisibility = settings.showAdvancedVisibilities && supportsLocalOnly();

  const postMutation = usePostStatus(
    {
      target: isTopic
        ? { kind: 'topic', tag: props.tag }
        : { kind: 'reply', threadId: props.threadId, replyToId: replyTo?.id },
      content,
      spoilerText,
      visibility,
      language,
      poll,
      scheduledAt,
      sensitive,
      tabletop,
      attachments,
      readyAttachmentIds,
      quoteParams: () => quoting.paramsFor(visibility),
    },
    {
      onSuccess: (status) => {
        setContent(topicSeed);

        setSpoilerText('');
        setError('');
        const noun = isTopic ? 'Topic' : 'Reply';
        setSuccess(
          status ? '' : `${noun} scheduled for ${new Date(scheduledAt).toLocaleString()}`,
        );
        setScheduledAt('');
        quoting.setChoice('default');
        setSensitive(defaultSensitive);
        setSensitiveTouched(false);
        setPoll(null);
        resetAttachments();
        setPrefilledFor(null);
        setHadDraft(false);
        clearDraft(draftKey);
        if (isTopic) props.onPosted(status);
        else onClearReplyTo?.();
      },
      onError: (err: unknown) => {
        setError(errorMessage(err, isTopic ? 'Failed to post topic' : 'Failed to post reply'));
      },
    },
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const altNotice = settings.requireAltText ? flagMissingAlt() : null;
    if (altNotice) {
      setError(altNotice);
      return;
    }
    postMutation.mutate();
  };

  // A topic holding only its `#tag ` seed has nothing to say yet.
  const hasBody = content.trim().length > 0 && content.trim() !== topicSeed.trim();
  const canSubmit =
    !postMutation.isPending &&
    !anyUploading &&
    !overLimit &&
    pollOk &&
    (hasBody || readyAttachmentIds.length > 0 || !!poll);

  return (
    <div className={isTopic ? undefined : styles.wrap}>
      {!isTopic && (
        <header className={styles.heading}>
          <h2 className={styles.headingTitle}>
            {replyTo ? 'Reply with quote' : 'Post a reply'}
          </h2>
          {replyTo && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span className={styles.replyTo}>
                Replying to <strong>@{replyTo.account.acct}</strong>
              </span>
              <Button
                kind="ghost"
                size="sm"
                hasIconOnly
                iconDescription="Clear reply target"
                tooltipAlignment="end"
                renderIcon={Close}
                onClick={() => {
                  onClearReplyTo?.();
                  setPrefilledFor(null);
                }}
              />
            </div>
          )}
        </header>
      )}

      {hadDraft && (
        <div style={{ padding: '0.5rem 1.25rem' }}>
          <InlineNotification
            kind="info"
            title="Draft restored"
            subtitle={`Your previous ${isTopic ? 'topic' : 'reply'} was loaded from this device.`}
            lowContrast
            onCloseButtonClick={() => setHadDraft(false)}
          />
        </div>
      )}

      <form className={styles.form} onSubmit={handleSubmit}>
        {quoted && <QuotedPostPreview quoted={quoted} availability={quoting.availability} />}

        <TextInput
          id={`${ids}-title`}
          labelText="Subject / content warning (optional)"
          placeholder="e.g. chapter 2, spoilers, language"
          value={spoilerText}
          onChange={(e) => setSpoilerText(e.target.value)}
          disabled={postMutation.isPending}
        />

        <div style={{ color: 'var(--cds-text-primary)', position: 'relative' }}>
          <ComposerEditor
            value={content}
            onChange={setContent}
            placeholder={isTopic ? 'Write your topic…' : 'Write your reply…'}
            mode={mode}
            onModeChange={setMode}
            onSetSpoilerText={setSpoilerText}
          />
        </div>

        <div className={styles.mediaBar}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <Attachment size={16} aria-hidden="true" />
            Up to {mb(imageLimit)} images / {mb(videoLimit)} video, max {maxAttachments} attachments.
          </span>
          <Button
            kind="ghost"
            size="sm"
            renderIcon={Attachment}
            disabled={attachments.length >= maxAttachments || postMutation.isPending || !!poll}
            onClick={() => fileInputRef.current?.click()}
          >
            Add media
          </Button>
          <input
            ref={fileInputRef}
            aria-label="Add media"
            type="file"
            accept="image/*,video/*"
            multiple
            hidden
            onChange={(e) => onFilesPicked(e.target.files)}
          />
        </div>

        <PollComposer
          value={poll}
          onChange={setPoll}
          disabled={postMutation.isPending || attachments.length > 0}
        />

        {attachments.length > 0 && (
          <ul className={styles.attachments} aria-label="Pending attachments">
            {attachments.map((a) => (
              <li key={a.id} className={styles.attachment}>
                <div className={styles.attachmentHeader}>
                  <span className={styles.attachmentName}>{a.file.name}</span>
                  <Button
                    kind="ghost"
                    size="sm"
                    hasIconOnly
                    iconDescription="Remove"
                    tooltipAlignment="end"
                    renderIcon={Close}
                    onClick={() => removeAttachment(a.id)}
                  />
                </div>
                {a.file.type.startsWith('image/') && (
                  <FocalPointPicker
                    src={a.previewUrl}
                    name={a.file.name}
                    value={a.focus}
                    onChange={(focus) => updateFocus(a.id, focus)}
                  />
                )}
                {a.uploading && <InlineLoading description="Uploading…" />}
                {a.error && (
                  <InlineNotification
                    kind="error"
                    title="Upload failed"
                    subtitle={a.error}
                    lowContrast
                    hideCloseButton
                  />
                )}
                {a.attachmentId && (
                  <TextInput
                    id={`alt-${a.id}`}
                    labelText="Alt text"
                    placeholder="Describe this media for screen readers"
                    value={a.description}
                    onChange={(e) => updateDescription(a.id, e.target.value)}
                    size="sm"
                    invalid={altMissing.includes(a.id)}
                    invalidText="Alt text is required before posting."
                    warn={!a.description.trim()}
                    warnText="No alt text yet — screen-reader users won't know what this shows."
                  />
                )}
              </li>
            ))}
          </ul>
        )}

        {attachments.length > 0 && (
          <Toggle
            id={`${ids}-sensitive`}
            size="sm"
            labelText="Mark media as sensitive"
            toggled={sensitive}
            onToggle={(on) => {
              setSensitiveTouched(true);
              setSensitive(on);
            }}
            disabled={postMutation.isPending}
          />
        )}

        <ScheduleField
          value={scheduledAt}
          onChange={setScheduledAt}
          disabled={postMutation.isPending}
          label={`Schedule this ${isTopic ? 'topic' : 'reply'} for later (optional)`}
        />

        {error && (
          <InlineNotification
            kind="error"
            title="Could not post"
            subtitle={error}
            lowContrast
            onCloseButtonClick={() => setError('')}
          />
        )}

        {success && (
          <InlineNotification
            kind="success"
            title="Scheduled"
            subtitle={success}
            lowContrast
            onCloseButtonClick={() => setSuccess('')}
          />
        )}

        <div className={styles.footer}>
          <div className={styles.visibility}>
            <Select
              id={`${ids}-visibility`}
              labelText="Visibility"
              value={visibility}
              onChange={(e) => {
                setVisibilityTouched(true);
                setVisibility(e.target.value as typeof visibility);
              }}
              disabled={postMutation.isPending}
            >
              <SelectItem value="public" text="Public" />
              <SelectItem value="unlisted" text="Unlisted" />
              <SelectItem value="private" text="Followers only" />
              <SelectItem
                value="direct"
                text={mode === 'table' || tabletop ? 'Direct (Secret whisper)' : 'Direct message'}
              />
              {showLocalVisibility && <SelectItem value="local" text="Local only" />}
            </Select>
            {visibility === 'direct' && (
              <p className={styles.whisperHint}>
                🔒 Secret whisper: visible only to mentioned accounts.
              </p>
            )}
          </div>

          {quoting.supported && (
            <QuotePolicySelect
              id={`${ids}-quote-policy`}
              value={quoting.choice}
              onChange={quoting.setChoice}
              serverDefault={quoting.serverDefault}
              visibility={visibility}
              disabled={postMutation.isPending}
              className={styles.quotePolicy}
              hintClassName={styles.quoteHint}
            />
          )}

          <div className={styles.language}>
            <LanguageSelect
              id={`${ids}-language`}
              value={language}
              onChange={setLanguageChoice}
              disabled={postMutation.isPending}
            />
          </div>

          <div className={styles.submitGroup}>
            {postMutation.isPending && <InlineLoading description="Posting…" />}
            {pendingRolls && (
              <span className={styles.pendingRolls}>Dice roll on post</span>
            )}
            <CharCounter remaining={remaining} />
            {isTopic && (
              <Button kind="secondary" onClick={props.onCancel} disabled={postMutation.isPending}>
                Cancel
              </Button>
            )}
            <Button type="submit" disabled={!canSubmit}>
              {isTopic ? 'Post topic' : 'Post reply'}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
