import { Link } from 'react-router-dom';
import type { mastodon } from 'masto';
import SanitizedHtml from './SanitizedHtml';
import { displayNameOf, previewText, QUOTE_PREVIEW_CHARS } from '../utils/status';
import type { QuoteView } from '../utils/quotes';
import styles from './QuoteContext.module.css';

interface Props {
  post: mastodon.v1.Status;
  /** When true, this is a native quote post rather than an out-of-order reply. */
  isQuote?: boolean;
  /** Drop the "Jump to post" link where the quoted post is not on the page. */
  hideJump?: boolean;
}

export default function QuoteContext({ post, isQuote = false, hideJump = false }: Props) {
  // A content warning stands in for the text until the reader opens the quote.
  const preview = post.spoilerText ? `CW: ${post.spoilerText}` : previewText(post, QUOTE_PREVIEW_CHARS);
  const author = displayNameOf(post.account);

  return (
    <details className={styles.quote}>
      <summary className={styles.summary}>
        <span className={styles.caret} aria-hidden="true">▸</span>
        <span>
          {isQuote ? 'Quoting' : 'In reply to'} <span className={styles.author}>{author}</span>
        </span>
        <span className={styles.preview}>“{preview}”</span>
      </summary>
      <SanitizedHtml className={styles.body} html={post.content} />
      {!hideJump && (
        <div style={{ marginTop: '0.5rem' }}>
          <a href={`#post-${post.id}`} style={{ color: 'var(--cds-link-primary)', fontSize: '0.75rem' }}>
            Jump to post
          </a>
        </div>
      )}
    </details>
  );
}

/** A quote that is pending, declined, removed or hidden, or whose post came back as an id only. */
export function QuoteNotice({ view }: { view: Exclude<QuoteView, { kind: 'post' }> }) {
  return (
    <p className={styles.notice} role="note">
      {view.kind === 'notice' ? (
        view.text
      ) : (
        <>
          Quotes another post.{' '}
          <Link to={`/thread/${encodeURIComponent(view.id)}`}>Open the quoted post</Link>
        </>
      )}
    </p>
  );
}
