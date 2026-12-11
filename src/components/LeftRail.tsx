import { useState } from 'react';
import { NavLink } from 'react-router-dom';
// Not exported from the package index.
import BadgeIndicator from '@carbon/react/es/components/BadgeIndicator';
import { useAuth } from '../context/AuthContext';
import { clearRecentThreads, useRecentThreads } from '../utils/recentThreads';
import { unreadLabel } from '../utils/unreadLabel';
import { useLists, useNotificationCount, useUnreadConversationCount } from '../hooks/api';
import ConfirmModal from './ConfirmModal';
import ListsManagerModal from './ListsManagerModal';
import RailBoards from './RailBoards';
import RailWatching from './RailWatching';
import styles from './LeftRail.module.css';

interface Props {
  onNavigate?: () => void;
}

export default function LeftRail({ onNavigate }: Props) {
  const { credentials } = useAuth();
  const recents = useRecentThreads();
  const [listsModalOpen, setListsModalOpen] = useState(false);
  const [clearHistoryOpen, setClearHistoryOpen] = useState(false);

  const { data: lists = [] } = useLists();
  // Same cache entries as the header badges.
  const { data: unreadNotifications } = useNotificationCount();
  const { data: unreadMessages } = useUnreadConversationCount();

  if (!credentials) return null;

  const railBadge = (count: number | undefined) =>
    count && count > 0 ? (
      // The link's aria-label announces the count, so hide the visual number.
      <BadgeIndicator count={count} aria-hidden="true" />
    ) : null;

  return (
    <nav className={styles.rail} aria-label="Forum sections">
      <section className={styles.section}>
        <ul className={styles.list}>
          <li>
            <NavLink to="/home" className={styles.link} onClick={onNavigate}>
              Home
            </NavLink>
          </li>
          <li>
            <NavLink to="/feed" className={styles.link} onClick={onNavigate}>
              Feed
            </NavLink>
          </li>
          <li>
            <NavLink to="/explore" className={styles.link} onClick={onNavigate}>
              Explore
            </NavLink>
          </li>
          <li>
            <NavLink
              to="/messages"
              className={styles.link}
              aria-label={unreadLabel('Messages', unreadMessages)}
              onClick={onNavigate}
            >
              Messages
              {railBadge(unreadMessages)}
            </NavLink>
          </li>
          <li>
            <NavLink
              to="/notifications"
              className={styles.link}
              aria-label={unreadLabel('Notifications', unreadNotifications)}
              onClick={onNavigate}
            >
              Notifications
              {railBadge(unreadNotifications)}
            </NavLink>
          </li>
          <li>
            <NavLink to="/follow-requests" className={styles.link} onClick={onNavigate}>
              Follow requests
            </NavLink>
          </li>
          <li>
            <NavLink to="/scheduled" className={styles.link} onClick={onNavigate}>
              Scheduled posts
            </NavLink>
          </li>
          <li>
            <NavLink to="/mutes" className={styles.link} onClick={onNavigate}>
              Muted accounts
            </NavLink>
          </li>
        </ul>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.heading}>Recent threads</h2>
          {recents.length > 0 && (
            <button
              type="button"
              className={styles.clearButton}
              onClick={() => setClearHistoryOpen(true)}
            >
              Clear
            </button>
          )}
        </div>
        {recents.length === 0 ? (
          <p className={styles.empty}>Open a thread to see it here.</p>
        ) : (
          <ul className={styles.list}>
            {recents.slice(0, 10).map((t) => (
              <li key={t.id}>
                <NavLink
                  to={`/thread/${encodeURIComponent(t.id)}`}
                  className={styles.link}
                  onClick={onNavigate}
                  title={t.title}
                >
                  <span className={styles.threadTitle}>{t.title}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        )}
      </section>

      <RailWatching onNavigate={onNavigate} />

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.heading}>Lists</h2>
          <button
            type="button"
            className={styles.clearButton}
            onClick={() => setListsModalOpen(true)}
          >
            Manage
          </button>
        </div>
        {lists.length === 0 ? (
          <p className={styles.empty}>No lists yet.</p>
        ) : (
          <ul className={styles.list}>
            {lists.map((list) => (
              <li key={list.id}>
                <NavLink
                  to={`/list/${encodeURIComponent(list.id)}`}
                  className={styles.link}
                  onClick={onNavigate}
                >
                  <span className={styles.threadTitle}>{list.title}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        )}
      </section>

      <RailBoards onNavigate={onNavigate} />

      <ListsManagerModal open={listsModalOpen} onClose={() => setListsModalOpen(false)} />

      <ConfirmModal
        open={clearHistoryOpen}
        heading="Clear history"
        primaryText="Clear history"
        onConfirm={clearRecentThreads}
        onClose={() => setClearHistoryOpen(false)}
      >
        Clear your recent thread history? Boards and threads you open will start
        collecting here again.
      </ConfirmModal>
    </nav>
  );
}
