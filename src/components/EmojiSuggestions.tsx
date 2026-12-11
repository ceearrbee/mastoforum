/* eslint-disable jsx-a11y/prefer-tag-over-role, jsx-a11y/no-noninteractive-element-to-interactive-role */
// A listbox autocomplete on <ul>/<li>, since a native <select> can't render the image
// rows or float as an overlay.
import type { mastodon } from 'masto';
import styles from './ComposerAutocomplete.module.css';

interface Props {
  emojis: ReadonlyArray<mastodon.v1.CustomEmoji>;
  selected: number;
  onPick: (index: number) => void;
}

/** Result rows for the composer `:short` autocomplete popover. */
export default function EmojiSuggestions({ emojis, selected, onPick }: Props) {
  return (
    <ul className={styles.list} role="listbox" aria-label="Emoji suggestions">
      {emojis.map((emoji, idx) => (
        <li
          key={emoji.shortcode}
          role="option"
          aria-selected={idx === selected}
          className={`${styles.row} ${idx === selected ? styles.active : ''}`}
          // mousedown (not click) so we act before the editor blurs.
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(idx);
          }}
        >
          <img
            src={emoji.staticUrl || emoji.url}
            alt=""
            className={styles.emojiImg}
            loading="lazy"
            decoding="async"
          />
          <span className={styles.rowText}>
            <span className={styles.rowName}>:{emoji.shortcode}:</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
