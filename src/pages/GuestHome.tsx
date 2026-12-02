import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useWideLayout } from '../hooks/useWideLayout';
import AsideLayout from '../components/AsideLayout';
import BoardSearch from '../components/BoardSearch';
import PageHeading from '../components/PageHeading';
import TagPill from '../components/TagPill';
import TrendingPanel from '../components/TrendingPanel';
import { hostOf } from '../utils/handles';
import { STARTER_TAGS } from '../config';
import styles from './Home.module.css';

/** Home for a visitor reading one instance without an account. */
export default function GuestHome() {
  const { guestInstance } = useAuth();
  const wide = useWideLayout();

  return (
    <AsideLayout aside={<TrendingPanel parts={['tags']} />} label="Trending tags">
      <div className={styles.page}>
        <PageHeading className={styles.pageTitle}>
          {guestInstance ? hostOf(guestInstance) : 'Home'}
        </PageHeading>

        <BoardSearch id="guest-search-tag" />

        <section className={styles.onboard} aria-label="Getting started">
          <h2 className={styles.onboardTitle}>Read public boards</h2>
          <p className={styles.onboardLead}>
            Every hashtag is a <strong>board</strong>. Open one below, or read the{' '}
            <Link to="/feed">local timeline</Link>.
          </p>
          <div className={styles.onboardTags}>
            {STARTER_TAGS.map((tag) => (
              <TagPill key={tag} name={tag} />
            ))}
          </div>
        </section>

        <TrendingPanel parts={wide ? ['posts', 'links'] : undefined} />
      </div>
    </AsideLayout>
  );
}
