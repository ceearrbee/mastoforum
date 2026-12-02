import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { RAIL_TAGS_LIMIT } from '../config';
import { useFeaturedTags, useFollowedTags } from '../hooks/api';
import styles from './LeftRail.module.css';

/** Pinned boards (featured tags) first, then followed tags capped at RAIL_TAGS_LIMIT. */
export default function RailBoards({ onNavigate }: { onNavigate?: () => void }) {
  const { data: followedTags = [] } = useFollowedTags();
  const { data: pinned = [] } = useFeaturedTags();
  const [showAll, setShowAll] = useState(false);

  const pinnedNames = new Set(pinned.map((t) => t.name.toLowerCase()));
  const followed = followedTags.filter((t) => !pinnedNames.has(t.name.toLowerCase()));
  const visible = showAll ? followed : followed.slice(0, RAIL_TAGS_LIMIT);

  const boardLink = (name: string) => (
    <li key={name}>
      <NavLink
        to={`/board/${encodeURIComponent(name)}`}
        className={styles.link}
        onClick={onNavigate}
      >
        <span className={styles.tag}>#{name}</span>
      </NavLink>
    </li>
  );

  return (
    <>
      {pinned.length > 0 && (
        <section className={styles.section}>
          <h2 className={styles.heading}>Pinned boards</h2>
          <ul className={styles.list}>{pinned.map((t) => boardLink(t.name))}</ul>
        </section>
      )}

      <section className={styles.section}>
        <h2 className={styles.heading}>Followed tags</h2>
        {followedTags.length === 0 ? (
          <p className={styles.empty}>You're not following any tags yet.</p>
        ) : (
          <ul className={styles.list}>{visible.map((t) => boardLink(t.name))}</ul>
        )}
        {followed.length > RAIL_TAGS_LIMIT && (
          <button
            type="button"
            className={styles.clearButton}
            aria-expanded={showAll}
            onClick={() => setShowAll((v) => !v)}
          >
            {showAll ? 'Show fewer' : `Show all (${followed.length})`}
          </button>
        )}
      </section>
    </>
  );
}
