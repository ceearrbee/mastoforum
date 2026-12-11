import { useState, type RefObject } from 'react';
import {
  InlineLoading,
  InlineNotification,
  Select,
  SelectItem,
  TextInput,
} from '@carbon/react';
// Not exported from the package index.
import { SidePanel } from '@carbon/react/es/components/SidePanel/SidePanel';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useAuth } from '../context/AuthContext';
import { useSettings, type VisibilityType } from '../context/SettingsContext';
import { graphemeLength } from '../utils/text';
import { errorMessage } from '../utils/apiErrors';
import { stripHtml } from '../utils/sanitize';
import { useStatusSource } from '../hooks/api/useStatusSource';
import { getMaxCharacters } from '../utils/instanceConfig';
import { useDefaultLanguage } from '../utils/queries';
import { estimateResolvedContent, resolveRollCommands } from '../utils/ttrpg/format';
import CharCounter from './CharCounter';
import LanguageSelect from './LanguageSelect';
import ComposerEditor from './ComposerEditor';
import { qk } from '../hooks/api/queryKeys';
import { useSidePanelClose } from '../utils/sidePanelStack';
import styles from './StatusComposerModal.module.css';

type ComposerVisibility = VisibilityType | 'local';

/** Editing only; new topics go through NewTopicModal and the reply form. */
export type ComposerMode = { kind: 'edit'; status: mastodon.v1.Status };

interface Props {
  open: boolean;
  onClose: () => void;
  mode: ComposerMode;
  /** Element to hand focus back to when the panel closes. */
  launcherRef?: RefObject<HTMLElement | null>;
}

export default function StatusComposerModal({ open, onClose, mode, launcherRef }: Props) {
  const handleRequestClose = useSidePanelClose(open, onClose);

  const { client } = useAuth();
  const { settings } = useSettings();
  const queryClient = useQueryClient();

  const sessionKey = open
    ? `edit:${mode.status.id}:${mode.status.editedAt ?? mode.status.createdAt}`
    : 'closed';

  const [seededFor, setSeededFor] = useState<string | null>(null);
  const [sourceSeededFor, setSourceSeededFor] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [spoilerText, setSpoilerText] = useState('');
  const [visibility, setVisibility] = useState<ComposerVisibility>('public');
  // null keeps the post's own language (or the default) until the author picks one.
  const [languageChoice, setLanguageChoice] = useState<string | null>(null);
  const defaultLang = useDefaultLanguage();
  const language = languageChoice ?? mode.status.language ?? defaultLang ?? '';
  const [error, setError] = useState('');

  const tabletop = settings.tabletopTools;

  // Mastodon returns `status.text` as null outside a delete response, so the
  // edit form loads the editable source separately.
  const sourceQuery = useStatusSource(mode.status.id, sessionKey, open);
  const loadingSource = open && sourceSeededFor !== sessionKey;

  // Re-seed during render when the session changes. Closing does not reset, so
  // a draft for the same post survives close and reopen; a new sessionKey
  // (the post was edited meanwhile) reseeds.
  if (open && seededFor !== sessionKey) {
    setSeededFor(sessionKey);
    setContent('');
    setSpoilerText(mode.status.spoilerText ?? '');
    setVisibility(mode.status.visibility as ComposerVisibility);
    setLanguageChoice(null);
    setError('');
  }

  // Seed the text once the source fetch settles; a failure falls back to the
  // post's rendered content as plain text.
  if (
    loadingSource &&
    seededFor === sessionKey &&
    (sourceQuery.isSuccess || sourceQuery.isError)
  ) {
    setSourceSeededFor(sessionKey);
    if (sourceQuery.isSuccess) {
      setContent(sourceQuery.data.text);
      setSpoilerText(sourceQuery.data.spoilerText);
    } else {
      setContent(mode.status.text ?? stripHtml(mode.status.content));
    }
  }

  const mutation = useMutation({
    mutationFn: async () => {
      if (!client) throw new Error('Not authenticated');
      const raw = content.trim();
      if (!raw) throw new Error('Post content cannot be empty');
      // Bake any pending `/roll` so every client sees the same numbers.
      const trimmed = tabletop ? resolveRollCommands(raw) : raw;
      return client.v1.statuses
        .$select(mode.status.id)
        .update({ status: trimmed, spoilerText, language: language || undefined });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.threadAll() });
      onClose();
    },
    onError: (err: unknown) => {
      setError(errorMessage(err, 'Could not save'));
    },
  });

  // Cancel throws the draft away; Escape and the X keep it for the next open.
  const discard = () => {
    setSeededFor(null);
    setSourceSeededFor(null);
    onClose();
  };

  const maxChars = getMaxCharacters();
  const counted = tabletop ? estimateResolvedContent(content) : content;
  const remaining = maxChars - (graphemeLength(counted) + graphemeLength(spoilerText));
  const overLimit = remaining < 0;

  const body = loadingSource ? (
    <InlineLoading description="Loading post…" />
  ) : (
    <div className={styles.body}>
      <TextInput
        id="compose-spoiler"
        labelText="Subject / content warning (optional)"
        placeholder="e.g. chapter 2, spoilers, language"
        value={spoilerText}
        onChange={(e) => setSpoilerText(e.target.value)}
        disabled={mutation.isPending}
      />
      <div className={`${styles.editor} ${styles.editorWrap}`}>
        <ComposerEditor
          value={content}
          onChange={setContent}
          placeholder="Write your post…"
          onSetSpoilerText={setSpoilerText}
        />
      </div>
      <div className={styles.counterRow}>
        <CharCounter remaining={remaining} />
      </div>
      <LanguageSelect
        id="compose-language"
        value={language}
        onChange={setLanguageChoice}
        disabled={mutation.isPending}
      />
      <Select
        id="compose-visibility"
        labelText="Visibility"
        value={visibility}
        onChange={(e) => setVisibility(e.target.value as ComposerVisibility)}
        disabled
      >
        <SelectItem value="public" text="Public" />
        <SelectItem value="unlisted" text="Unlisted" />
        <SelectItem value="private" text="Followers only" />
        <SelectItem value="direct" text="Direct message" />
        <SelectItem value="local" text="Local only" />
      </Select>
      <p className={styles.hint}>Visibility cannot be changed after posting.</p>
      {error && (
        <InlineNotification
          kind="error"
          title="Save failed"
          subtitle={error}
          lowContrast
          onCloseButtonClick={() => setError('')}
        />
      )}
    </div>
  );

  return (
    <SidePanel
      open={open}
      onRequestClose={handleRequestClose}
      title="Edit post"
      placement="right"
      size="md"
      animateTitle={false}
      // Carbon's prop type has a non-null current (pre-React-19 RefObject); ours allows null.
      launcherButtonRef={launcherRef as RefObject<HTMLElement>}
      actions={[
        { kind: 'secondary', label: 'Cancel', onClick: discard },
        {
          kind: 'primary',
          label: mutation.isPending ? 'Saving…' : 'Save changes',
          onClick: () => mutation.mutate(),
          disabled: loadingSource || mutation.isPending || !content.trim() || overLimit,
        },
      ]}
    >
      {body}
    </SidePanel>
  );
}
