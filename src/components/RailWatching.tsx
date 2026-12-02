import { useState } from 'react';
import { NavLink, useMatch } from 'react-router-dom';
import { Close } from '@carbon/icons-react';
import { WATCH_REFRESH_LIMIT } from '../config';
import { useWatchedThreads } from '../hooks/api';
import { unwatchThread } from '../utils/watchedThreads';
import VisuallyHidden from './VisuallyHidden';
import styles from './LeftRail.module.css';

/** Watched threads with unread counts. The default view is the refreshed set. */
export default function RailWatching({ onNavigate }: { onNavigate?: () => void }) {
  // The open thread's page owns its query, so the rail must not fetch it too.
  const openId = useMatch('/thread/:id')?.params.id;
  const watched = useWatchedThreads(openId);
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? watched : watched.slice(0, WATCH_REFRESH_LIMIT);

  return (
    <section className={styles.section}>
      <h2 className={styles.heading}>Watching</h2>
      {watched.length === 0 ? (
        <p className={styles.empty}>Watch a thread to follow it here.</p>
      ) : (
        <ul className={styles.list}>
          {visible.map((t) => (
            <li key={t.id} className={styles.watchItem}>
              <NavLink
                to={`/thread/${encodeURIComponent(t.id)}`}
                className={`${styles.link} ${styles.watchLink}`}
                onClick={onNavigate}
                title={t.title}
              >
                <span className={styles.threadTitle}>{t.title}</span>
                {t.unread !== null && t.unread > 0 && (
                  <>
                    {/* Explicit spaces keep the link's accessible name word-separated. */}{' '}
                    <span className={styles.unread}>
                      {t.unread} <VisuallyHidden>unread</VisuallyHidden>
                    </span>
                  </>
                )}
              </NavLink>
              <button
                type="button"
                className={styles.iconButton}
                aria-label={`Stop watching ${t.title}`}
                title="Stop watching"
                onClick={() => unwatchThread(t.id)}
              >
                <Close size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {watched.length > WATCH_REFRESH_LIMIT && (
        <button
          type="button"
          className={styles.clearButton}
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
        >
          {showAll ? 'Show fewer' : `Show all (${watched.length})`}
        </button>
      )}
    </section>
  );
}
