import { Link } from 'react-router-dom';
import { Button } from '@carbon/react';
import { View, ViewFilled } from '@carbon/icons-react';
import AvatarChip from './AvatarChip';
import EmojiText from './EmojiText';
import type { ThreadData } from '../hooks/api/useThread';
import { threadFacts } from '../utils/threadFacts';
import { displayNameOf } from '../utils/status';
import { relativeTime } from '../utils/time';
import styles from './SideFacts.module.css';

/** Participants listed by name; the rest are counted. */
const PARTICIPANTS_SHOWN = 8;

interface Props {
  data: ThreadData;
  /** Board the reader came from, else the root's first tag. */
  board?: string;
  /** Omitted for guests, who cannot watch. */
  watching?: boolean;
  onToggleWatch?: () => void;
  /** When set, Watch is disabled and shows this as its tooltip (the watch list is full). */
  watchDisabledReason?: string;
}

/** Right column of the thread page: who is in it, how long it is, where it lives. */
export default function ThreadFacts({ data, board, watching = false, onToggleWatch, watchDisabledReason }: Props) {
  const { replies, participants, root, lastReplyAt } = threadFacts(data);
  const shown = participants.slice(0, PARTICIPANTS_SHOWN);

  return (
    <section className={styles.facts} aria-label="Thread facts">
      <h2 className={styles.heading}>Thread facts</h2>
      <dl className={styles.list}>
        {board && (
          <div className={styles.row}>
            <dt>Board</dt>
            <dd>
              <Link to={`/board/${encodeURIComponent(board)}`}>#{board}</Link>
            </dd>
          </div>
        )}
        <div className={styles.row}>
          <dt>Started</dt>
          <dd>
            <time dateTime={root.createdAt}>{relativeTime(root.createdAt)}</time> by{' '}
            <EmojiText text={displayNameOf(root.account)} emojis={root.account.emojis} />
          </dd>
        </div>
        <div className={styles.row}>
          <dt>Replies</dt>
          <dd>{replies}</dd>
        </div>
        {lastReplyAt && (
          <div className={styles.row}>
            <dt>Last reply</dt>
            <dd>
              <time dateTime={lastReplyAt}>{relativeTime(lastReplyAt)}</time>
            </dd>
          </div>
        )}
        <div className={styles.row}>
          <dt>Participants</dt>
          <dd>{participants.length}</dd>
        </div>
      </dl>

      <ul className={styles.people} aria-label="Participants">
        {shown.map(({ account, posts }) => (
          <li key={account.id} className={styles.person}>
            <AvatarChip account={account} size="sm" />
            <span className={styles.personName}>
              <EmojiText text={displayNameOf(account)} emojis={account.emojis} />
            </span>
            <span className={styles.personCount}>{posts}</span>
          </li>
        ))}
        {participants.length > shown.length && (
          <li className={styles.more}>+{participants.length - shown.length} more</li>
        )}
      </ul>

      {onToggleWatch && (
        <Button
          kind="tertiary"
          size="sm"
          renderIcon={watching ? ViewFilled : View}
          aria-pressed={watching}
          onClick={onToggleWatch}
          disabled={watchDisabledReason !== undefined}
          title={watchDisabledReason}
        >
          {watching ? 'Stop watching' : 'Watch thread'}
        </Button>
      )}
    </section>
  );
}
