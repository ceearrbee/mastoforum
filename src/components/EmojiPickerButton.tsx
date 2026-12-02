/* eslint-disable jsx-a11y/prefer-tag-over-role */
// A popover dialog of emoji buttons; <dialog> is modal-only, which would trap
// focus away from the editor the emoji is inserted into.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@carbon/react';
import { FaceSatisfied } from '@carbon/icons-react';
import type { Editor } from 'codemirror';
import type { mastodon } from 'masto';
import { emojiInsertText, groupEmojis } from '../utils/emoji';
import styles from './EmojiPickerButton.module.css';

interface Props {
  /** The CodeMirror 5 instance behind the EasyMDE editor, once available. */
  cm: Editor | null;
  /** Emoji to offer, already limited to those the instance shows in its picker. */
  emojis: ReadonlyArray<mastodon.v1.CustomEmoji>;
}

/** Composer toolbar button opening a searchable grid of the instance's custom emoji. */
export default function EmojiPickerButton({ cm, emojis }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const groups = useMemo(() => groupEmojis(emojis, query), [emojis, query]);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const close = () => {
    setOpen(false);
    setQuery('');
  };

  const pick = (shortcode: string) => {
    if (!cm) return;
    const from = cm.getCursor('from');
    const before = (cm.getLine(from.line) ?? '').slice(0, from.ch);
    cm.replaceSelection(emojiInsertText(shortcode, before));
    close();
    cm.focus();
  };

  return (
    <div
      ref={wrapRef}
      className={styles.wrap}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          close();
        }
      }}
    >
      <Button
        kind="ghost"
        size="sm"
        renderIcon={FaceSatisfied}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => (open ? close() : setOpen(true))}
      >
        Emoji
      </Button>
      {open && (
        <div role="dialog" aria-label="Custom emoji" className={styles.popover}>
          <input
            ref={searchRef}
            type="search"
            className={styles.search}
            aria-label="Search emoji"
            placeholder="Search emoji"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className={styles.scroll}>
            {groups.length === 0 && <p className={styles.empty}>No emoji match.</p>}
            {groups.map((group) => (
              <section key={group.category} aria-label={group.category || 'Other'}>
                <h3 className={styles.category}>{group.category || 'Other'}</h3>
                <div className={styles.grid}>
                  {group.emojis.map((emoji) => (
                    <button
                      key={emoji.shortcode}
                      type="button"
                      className={styles.cell}
                      title={`:${emoji.shortcode}:`}
                      aria-label={`:${emoji.shortcode}:`}
                      onClick={() => pick(emoji.shortcode)}
                    >
                      <img
                        src={emoji.staticUrl || emoji.url}
                        alt=""
                        className={styles.img}
                        loading="lazy"
                        decoding="async"
                      />
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
