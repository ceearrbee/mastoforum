import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useSettings, type FeedDetail } from '../context/SettingsContext';
import {
  useFeedTimeline,
  useLastReply,
  useThreadActivity,
  type FeedSource,
} from '../hooks/api';
import { useMarker } from '../hooks/api/useMarker';
import GuestReadError from '../components/GuestReadError';
import PageHeading from '../components/PageHeading';
import PaginatedList from '../components/PaginatedList';
import SortPills, { PillGroup } from '../components/SortPills';
import TopicRow from '../components/TopicRow';
import WindowedList from '../components/WindowedList';
import { TOPIC_VIRTUALIZE_THRESHOLD } from '../config';
import { isReadRefused } from '../utils/access';
import { compareIds } from '../utils/ids';
import { newestId } from '../utils/markers';
import { sortPosts, type SortKey } from '../utils/sortPosts';
import { displayStatus } from '../utils/status';
import styles from './Feed.module.css';

const SOURCES: { key: FeedSource; label: string }[] = [
  { key: 'home', label: 'Home' },
  { key: 'local', label: 'Local' },
  { key: 'federated', label: 'Federated' },
];

/** Guests have no home timeline; the other two are public reads. */
const GUEST_SOURCES = SOURCES.filter(({ key }) => key !== 'home');

const DETAIL: { key: FeedDetail; label: string }[] = [
  { key: 'titles', label: 'Titles' },
  { key: 'expanded', label: 'Expanded' },
  { key: 'full', label: 'Full posts' },
];

const MEDIA_VISIBILITY: { key: 'show' | 'hide'; label: string }[] = [
  { key: 'show', label: 'Show media' },
  { key: 'hide', label: 'Hide media' },
];

/** Row height in px per detail level assumed until a row is measured, and the gap between rows. */
const ROW_ESTIMATE: Record<FeedDetail, number> = { titles: 96, expanded: 200, full: 360 };
const ROW_GAP = 10;

const EMPTY_MESSAGE: Record<FeedSource, string> = {
  home: 'No topics in your home timeline yet.',
  local: 'No topics on this instance yet.',
  federated: 'No topics in the federated timeline yet.',
};

/** How long the home Feed stays in view before its newest topic counts as read. */
const READ_DWELL_MS = 3_000;

export default function Feed() {
  const { credentials, isGuest } = useAuth();
  const { settings, updateSettings } = useSettings();
  const [sort, setSort] = useState<SortKey>('activity');
  // A saved 'home' choice reads the local timeline while nobody is signed in.
  const source: FeedSource = isGuest && settings.feedSource === 'home' ? 'local' : settings.feedSource;

  const {
    items: posts,
    isLoading,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useFeedTimeline(source);

  // Only the home timeline has a synced marker. The baseline is taken once, so
  // "New" tags stay put while the marker moves forward behind them.
  const marker = useMarker('home');
  const isHome = source === 'home';
  const [baseline, setBaseline] = useState<string | null | undefined>(undefined);
  if (baseline === undefined && marker.ready) setBaseline(marker.lastReadId ?? null);

  const newest = useMemo(() => newestId(posts.map((p) => p.id)), [posts]);
  const { ready: markerReady, advance: advanceMarker } = marker;
  useEffect(() => {
    if (!isHome || !markerReady || !newest) return;
    const timer = setTimeout(() => {
      if (document.visibilityState === 'visible') advanceMarker(newest);
    }, READ_DWELL_MS);
    return () => clearTimeout(timer);
  }, [isHome, markerReady, newest, advanceMarker]);

  const activityOf = useThreadActivity();
  const lastReplyOf = useLastReply();
  const sorted = useMemo(() => sortPosts(posts, sort, activityOf), [posts, sort, activityOf]);
  const getItemKey = useCallback((i: number) => sorted[i].id, [sorted]);
  const rowEstimate = ROW_ESTIMATE[settings.feedDetail];
  const estimateSize = useCallback(() => rowEstimate, [rowEstimate]);

  if (!credentials && !isGuest) {
    return (
      <div className={styles.page}>
        <PageHeading className={styles.heading}>Feed</PageHeading>
        <p className={styles.empty}>Sign in to view your feed.</p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <PageHeading className={styles.heading}>Feed</PageHeading>

      <div className={styles.toolbar}>
        <PillGroup
          options={isGuest ? GUEST_SOURCES : SOURCES}
          value={source}
          onChange={(key) => updateSettings({ feedSource: key })}
          label="Feed source"
        />
        <SortPills value={sort} onChange={setSort} />
        <PillGroup
          options={DETAIL}
          value={settings.feedDetail}
          onChange={(key) => updateSettings({ feedDetail: key })}
          label="Post detail"
        />
        <PillGroup
          options={MEDIA_VISIBILITY}
          value={settings.feedShowMedia ? 'show' : 'hide'}
          onChange={(key) => updateSettings({ feedShowMedia: key === 'show' })}
          label="Media visibility"
        />
      </div>

      {isGuest && isReadRefused(error) ? (
        <GuestReadError />
      ) : (
        <PaginatedList
          items={posts}
          isLoading={isLoading}
          error={error}
          errorTitle="Failed to load feed"
          emptyMessage={EMPTY_MESSAGE[source]}
          emptyClassName={styles.empty}
          skeletonRows={5}
          hasNextPage={hasNextPage}
          isFetchingNextPage={isFetchingNextPage}
          fetchNextPage={fetchNextPage}
        >
          <WindowedList
            className={styles.list}
            virtualize={sorted.length > TOPIC_VIRTUALIZE_THRESHOLD}
            count={sorted.length}
            getItemKey={getItemKey}
            estimateSize={estimateSize}
            gap={ROW_GAP}
            overscan={8}
            renderItem={(i) => (
              <TopicRow
                post={sorted[i]}
                headingLevel={2}
                detail={settings.feedDetail}
                showMedia={settings.feedShowMedia}
                enhanceTabletop={settings.tabletopTools}
                lastReply={lastReplyOf(displayStatus(sorted[i]).id)}
                unread={isHome && !!baseline && compareIds(sorted[i].id, baseline) > 0}
              />
            )}
          />
        </PaginatedList>
      )}
    </div>
  );
}
