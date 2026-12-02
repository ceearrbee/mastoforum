import type { mastodon } from 'masto';
import TrendingPanel from './TrendingPanel';
import { usesToday, weeklyUsage } from '../utils/tagUsage';
import styles from './SideFacts.module.css';

interface Props {
  tag: string;
  /** Tag details; absent while loading or when the server refused them. */
  info?: mastodon.v1.Tag;
}

/** Right column of a board: usage figures from the tag's history, then trending tags. */
export default function BoardFacts({ tag, info }: Props) {
  const usage = info ? weeklyUsage(info) : null;

  return (
    <>
      <section className={styles.facts} aria-label="About this board">
        <h2 className={styles.heading}>About #{tag}</h2>
        {info && usage ? (
          <dl className={styles.list}>
            <div className={styles.row}>
              <dt>Posts this week</dt>
              <dd>{usage.posts}</dd>
            </div>
            <div className={styles.row}>
              <dt>People on the busiest day</dt>
              <dd>{usage.peakPeople}</dd>
            </div>
            <div className={styles.row}>
              <dt>Posts today</dt>
              <dd>{usesToday(info)}</dd>
            </div>
            {typeof info.following === 'boolean' && (
              <div className={styles.row}>
                <dt>You follow it</dt>
                <dd>{info.following ? 'Yes' : 'No'}</dd>
              </div>
            )}
          </dl>
        ) : (
          <p className={styles.empty}>No usage figures from this server.</p>
        )}
      </section>
      <TrendingPanel parts={['tags']} />
    </>
  );
}
