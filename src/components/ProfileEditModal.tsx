import { useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Checkbox, InlineNotification, Modal, TextArea, TextInput } from '@carbon/react';
import type { mastodon } from 'masto';
import { useAuth } from '../context/AuthContext';
import { requireClient } from '../utils/client';
import { errorMessage } from '../utils/apiErrors';
import { pushToast } from '../utils/toast';
import AvatarChip from './AvatarChip';
import { qk } from '../hooks/api/queryKeys';
import styles from './ProfileEditModal.module.css';

/** Mastodon's default limits; instances can raise them but 4 rows is the web UI's layout. */
const FIELD_SLOTS = 4;
const DISPLAY_NAME_MAX = 30;
const NOTE_MAX = 500;
const FIELD_MAX = 255;

interface Props {
  /** Your own account as returned by `verify_credentials`, with its plain-text `source`. */
  account: mastodon.v1.AccountCredentials;
  onClose: () => void;
}

interface FieldDraft {
  name: string;
  value: string;
}

function initialFields(account: mastodon.v1.AccountCredentials): FieldDraft[] {
  const current = account.source?.fields ?? [];
  return Array.from({ length: FIELD_SLOTS }, (_, i) => ({
    name: current[i]?.name ?? '',
    value: current[i]?.value ?? '',
  }));
}

/** A file picker button with a hidden input, so tests and screen readers reach the input by label. */
function ImagePicker({
  label,
  file,
  onPick,
  children,
}: {
  label: string;
  file: File | null;
  onPick: (file: File | null) => void;
  children: ReactNode;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className={styles.picker}>
      {children}
      <div className={styles.pickerControls}>
        <Button kind="tertiary" size="sm" onClick={() => inputRef.current?.click()}>
          {`Change ${label.toLowerCase()}`}
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          hidden
          aria-label={`${label} image`}
          onChange={(e) => onPick(e.target.files?.[0] ?? null)}
        />
        {file && <span className={styles.fileName}>{file.name}</span>}
      </div>
    </div>
  );
}

/**
 * Carbon dialog that edits your own profile through `updateCredentials`: display
 * name, bio, avatar, header, up to four label/content fields, and the locked, bot
 * and discoverable flags. Mount it only while open so the form starts from the
 * account's current values each time.
 */
export default function ProfileEditModal({ account, onClose }: Props) {
  const id = useId();
  const { client, credentials } = useAuth();
  const queryClient = useQueryClient();

  const [displayName, setDisplayName] = useState(account.displayName ?? '');
  const [note, setNote] = useState(account.source?.note ?? '');
  const [fields, setFields] = useState<FieldDraft[]>(() => initialFields(account));
  const [locked, setLocked] = useState(!!account.locked);
  const [bot, setBot] = useState(!!account.bot);
  const [discoverable, setDiscoverable] = useState(!!(account.discoverable ?? account.source?.discoverable));
  const [avatar, setAvatar] = useState<File | null>(null);
  const [header, setHeader] = useState<File | null>(null);

  const save = useMutation({
    mutationFn: () =>
      requireClient(client).v1.accounts.updateCredentials({
        displayName,
        note,
        locked,
        bot,
        discoverable,
        // Every slot is sent: a blank pair is how Mastodon drops a field.
        fieldsAttributes: fields.map((f) => ({ name: f.name.trim(), value: f.value.trim() })),
        // Images are sent only when replaced; an absent key leaves the current one.
        ...(avatar ? { avatar } : {}),
        ...(header ? { header } : {}),
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(qk.verifyCredentials(credentials?.url), updated);
      queryClient.invalidateQueries({ queryKey: qk.accountAll() });
      pushToast({ kind: 'success', title: 'Profile updated' });
      onClose();
    },
  });

  const setField = (index: number, patch: Partial<FieldDraft>) =>
    setFields((prev) => prev.map((f, i) => (i === index ? { ...f, ...patch } : f)));

  // Portal to <body>: Carbon's modal renders inline and ancestors can clip it.
  return createPortal(
    <Modal
      open
      size="md"
      modalHeading="Edit profile"
      primaryButtonText={save.isPending ? 'Saving…' : 'Save'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={save.isPending}
      onRequestSubmit={() => save.mutate()}
      onRequestClose={onClose}
    >
      <div className={styles.form}>
        <ImagePicker label="Avatar" file={avatar} onPick={setAvatar}>
          <AvatarChip account={account} size="lg" />
        </ImagePicker>
        <ImagePicker label="Header" file={header} onPick={setHeader}>
          {account.header ? (
            <img src={account.header} alt="" className={styles.headerPreview} />
          ) : (
            <span className={styles.headerPreview} aria-hidden="true" />
          )}
        </ImagePicker>

        <TextInput
          id={`${id}-name`}
          labelText="Display name"
          value={displayName}
          maxLength={DISPLAY_NAME_MAX}
          onChange={(e) => setDisplayName(e.target.value)}
        />
        <TextArea
          id={`${id}-note`}
          labelText="Bio"
          rows={4}
          maxCount={NOTE_MAX}
          enableCounter
          value={note}
          onChange={(e) => setNote(e.target.value.slice(0, NOTE_MAX))}
        />

        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>Profile fields</legend>
          {fields.map((f, i) => (
            <div key={i} className={styles.fieldRow}>
              <TextInput
                id={`${id}-field-name-${i}`}
                labelText={`Field ${i + 1} label`}
                value={f.name}
                maxLength={FIELD_MAX}
                onChange={(e) => setField(i, { name: e.target.value })}
              />
              <TextInput
                id={`${id}-field-value-${i}`}
                labelText={`Field ${i + 1} content`}
                value={f.value}
                maxLength={FIELD_MAX}
                onChange={(e) => setField(i, { value: e.target.value })}
              />
            </div>
          ))}
        </fieldset>

        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>Privacy and visibility</legend>
          <Checkbox
            id={`${id}-locked`}
            labelText="Require approval for new followers"
            checked={locked}
            onChange={(_, { checked }) => setLocked(checked)}
          />
          <Checkbox
            id={`${id}-bot`}
            labelText="This is an automated account"
            checked={bot}
            onChange={(_, { checked }) => setBot(checked)}
          />
          <Checkbox
            id={`${id}-discoverable`}
            labelText="Suggest my account to others and list it in the directory"
            checked={discoverable}
            onChange={(_, { checked }) => setDiscoverable(checked)}
          />
        </fieldset>

        {save.error != null && (
          <InlineNotification
            kind="error"
            title="Could not save the profile"
            subtitle={errorMessage(save.error)}
            lowContrast
            hideCloseButton
          />
        )}
      </div>
    </Modal>,
    document.body,
  );
}
