import { lazy, Suspense, useMemo, useState } from 'react';
import { InlineLoading } from '@carbon/react';
import type { Editor } from 'codemirror';
import type { mastodon } from 'masto';
import { useSettings } from '../context/SettingsContext';
import { useCustomEmojis } from '../hooks/api';
import ComposerAutocomplete from './ComposerAutocomplete';
import EmojiPickerButton from './EmojiPickerButton';
import styles from './ComposerEditor.module.css';
import TabletopToolbar, { type WritingMode } from './TabletopToolbar';

// Loading the markdown editor (and its CSS) is deferred so it doesn't weigh
// down the initial bundle. Shared by the reply editor and the topic/edit modal.
const SimpleMdeReact = lazy(async () => {
  await import('easymde/dist/easymde.min.css');
  return import('react-simplemde-editor');
});

const NO_EMOJIS: mastodon.v1.CustomEmoji[] = [];

interface Props {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Prose/Table choice, lifted when the caller wants to persist it. */
  mode?: WritingMode;
  onModeChange?: (mode: WritingMode) => void;
  onSetSpoilerText?: (text: string) => void;
}

/** Markdown editor + `@`/`#`/`:emoji` autocomplete and an emoji picker; owns the CodeMirror ref so callers pass only value/onChange. */
export default function ComposerEditor({
  value,
  onChange,
  placeholder = 'Write…',
  mode,
  onModeChange,
  onSetSpoilerText,
}: Props) {
  const { settings } = useSettings();
  const [cm, setCm] = useState<Editor | null>(null);
  const [localMode, setLocalMode] = useState<WritingMode>('prose');
  const { data: emojis = NO_EMOJIS } = useCustomEmojis();
  const pickable = useMemo(() => emojis.filter((e) => e.visibleInPicker), [emojis]);
  // Stable identity so the editor isn't re-initialised on every render.
  const options = useMemo(
    () => ({ spellChecker: false, status: false, placeholder }),
    [placeholder],
  );

  return (
    <>
      {pickable.length > 0 && (
        <div className={styles.toolbar}>
          <EmojiPickerButton cm={cm} emojis={pickable} />
        </div>
      )}
      {settings.tabletopTools && (
        <TabletopToolbar
          cm={cm}
          mode={mode ?? localMode}
          onModeChange={onModeChange ?? setLocalMode}
          onSetSpoilerText={onSetSpoilerText}
        />
      )}
      <Suspense fallback={<InlineLoading description="Loading editor…" />}>
        <SimpleMdeReact
          value={value}
          onChange={onChange}
          options={options}
          getCodemirrorInstance={setCm}
        />
      </Suspense>
      <ComposerAutocomplete cm={cm} emojis={pickable} />
    </>
  );
}
