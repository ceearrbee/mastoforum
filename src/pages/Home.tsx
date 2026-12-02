import { useActionState, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  Form,
  InlineLoading,
  Stack,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  TextInput,
} from '@carbon/react';
import type { mastodon } from 'masto';
import { initiateMastodonLogin } from '../utils/auth';
import { errorMessage } from '../utils/apiErrors';
import { useAuth } from '../context/AuthContext';
import { useWideLayout } from '../hooks/useWideLayout';
import { useBookmarks, useFavourites, useFollowedTags } from '../hooks/api';
import { clearRecentThreads, useRecentThreads } from '../utils/recentThreads';
import AsideLayout from '../components/AsideLayout';
import BoardSearch from '../components/BoardSearch';
import PageHeading from '../components/PageHeading';
import TagPill from '../components/TagPill';
import BoardIndex from '../components/BoardIndex';
import ConfirmModal from '../components/ConfirmModal';
import RecentThreadRow from '../components/RecentThreadRow';
import TrendingPanel from '../components/TrendingPanel';
import WhoToFollow from '../components/WhoToFollow';
import AnnouncementsBanner from '../components/AnnouncementsBanner';
import PaginatedList from '../components/PaginatedList';
import { statusTitle } from '../utils/status';
import { APP_CONFIG, STARTER_TAGS } from '../config';
import GuestHome from './GuestHome';
import styles from './Home.module.css';

export default function Home() {
  const { credentials, isGuest, startGuest } = useAuth();
  const wide = useWideLayout();
  const recents = useRecentThreads();

  const [clearHistoryOpen, setClearHistoryOpen] = useState(false);

  const { data: followedTags = [] } = useFollowedTags();

  const bookmarksQuery = useBookmarks();
  const bookmarks = bookmarksQuery.items;

  const favouritesQuery = useFavourites();
  const favourites = favouritesQuery.items;

  // React 19 form action: pending + error come from useActionState rather than
  // hand-tracked `isLoggingIn`/`loginError` flags. Signing in redirects the
  // browser to the instance; "Browse" (the submitter's `intent`) stays here and
  // re-renders as guest Home. Either way the resolved value is the next error ('').
  const [loginError, loginAction, isLoggingIn] = useActionState<string, FormData>(
    async (_prev, formData) => {
      const value = String(formData.get('instance') ?? '').trim();
      if (!value) return '';
      try {
        if (formData.get('intent') === 'browse') await startGuest(value);
        else await initiateMastodonLogin(value);
        return '';
      } catch (err) {
        return errorMessage(err, 'Failed to connect to instance');
      }
    },
    '',
  );

  if (!credentials && isGuest) return <GuestHome />;

  if (!credentials) {
    return (
      <div className={styles.signin}>
        <h1 className={styles.signinTitle}>{APP_CONFIG.appName}</h1>
        <p className={styles.signinLead}>
          A forum-style frontend for Mastodon hashtag timelines. Connect to your instance to begin,
          or read its public boards first.
        </p>
        <Form action={loginAction}>
          <Stack gap={5}>
            <TextInput
              id="instance-url"
              name="instance"
              labelText="Mastodon instance"
              helperText="e.g. mastodon.social or writing.exchange"
              placeholder="mastodon.social"
              disabled={isLoggingIn}
              invalid={!!loginError}
              invalidText={loginError}
              required
            />
            {isLoggingIn ? (
              <InlineLoading description="Connecting…" />
            ) : (
              <div className={styles.signinActions}>
                <Button type="submit" name="intent" value="signin">
                  Connect &amp; sign in
                </Button>
                <Button type="submit" name="intent" value="browse" kind="tertiary">
                  Browse without signing in
                </Button>
              </div>
            )}
          </Stack>
        </Form>
      </div>
    );
  }

  const topRecents = recents.slice(0, 5);
  const firstRun = topRecents.length === 0 && followedTags.length === 0;

  // Wide screens move tags and suggestions to the right column and keep the rest here.
  const aside = (
    <>
      <TrendingPanel parts={['tags']} />
      <WhoToFollow />
    </>
  );

  return (
    <AsideLayout aside={aside} label="Discover">
      <div className={styles.page}>
        <PageHeading className={styles.pageTitle}>Home</PageHeading>
        <AnnouncementsBanner />

        <BoardSearch id="home-search-tag" />

        {firstRun && (
          <section className={styles.onboard} aria-label="Getting started">
            <h2 className={styles.onboardTitle}>Welcome to {APP_CONFIG.appName}</h2>
            <p className={styles.onboardLead}>
              Every hashtag is a <strong>board</strong> — posts become topics, and replies become
              threads you can read top-to-bottom. Search a tag above, or jump into a popular board:
            </p>
            <div className={styles.onboardTags}>
              {STARTER_TAGS.map((tag) => (
                <TagPill key={tag} name={tag} />
              ))}
            </div>
            <p className={styles.onboardHint}>
              Boards you follow and threads you open will show up here for quick access.
            </p>
          </section>
        )}

        {wide ? (
          <TrendingPanel parts={['posts', 'links']} />
        ) : (
          <>
            <TrendingPanel />
            <WhoToFollow />
          </>
        )}

        {followedTags.length > 0 && (
          <section className={styles.section} aria-label="Your boards">
            <h2 className={styles.heading}>Your boards</h2>
            <BoardIndex tags={followedTags} />
          </section>
        )}

        <section className={styles.section} aria-label="Saved posts">
          <Tabs>
            <TabList aria-label="Saved posts">
              <Tab>Bookmarks</Tab>
              <Tab>Favourites</Tab>
            </TabList>
            <TabPanels>
              <TabPanel className={styles.tabPanel}>
                <PaginatedList
                  items={bookmarks}
                  isLoading={bookmarksQuery.isLoading}
                  error={bookmarksQuery.error}
                  errorTitle="Couldn't load bookmarks"
                  emptyMessage="No bookmarked posts."
                  emptyClassName={styles.empty}
                  skeletonRows={3}
                  hasNextPage={bookmarksQuery.hasNextPage}
                  isFetchingNextPage={bookmarksQuery.isFetchingNextPage}
                  fetchNextPage={bookmarksQuery.fetchNextPage}
                >
                  {bookmarks.length > 0 && (
                    <PostLinkList
                      posts={bookmarks}
                      previewOf={statusTitle}
                      hint={(p) => `Saved from @${p.account.acct}`}
                    />
                  )}
                </PaginatedList>
              </TabPanel>
              <TabPanel className={styles.tabPanel}>
                <PaginatedList
                  items={favourites}
                  isLoading={favouritesQuery.isLoading}
                  error={favouritesQuery.error}
                  errorTitle="Couldn't load favourites"
                  emptyMessage="No favourited posts."
                  emptyClassName={styles.empty}
                  skeletonRows={3}
                  hasNextPage={favouritesQuery.hasNextPage}
                  isFetchingNextPage={favouritesQuery.isFetchingNextPage}
                  fetchNextPage={favouritesQuery.fetchNextPage}
                >
                  {favourites.length > 0 && (
                    <PostLinkList
                      posts={favourites}
                      previewOf={statusTitle}
                      hint={(p) => `By @${p.account.acct}`}
                    />
                  )}
                </PaginatedList>
              </TabPanel>
            </TabPanels>
          </Tabs>
        </section>

        {topRecents.length > 0 && (
          <section className={styles.section} aria-label="Continue reading">
            <div className={styles.sectionHeader}>
              <h2 className={styles.heading}>Continue reading</h2>
              <button
                type="button"
                className={styles.clearButton}
                onClick={() => setClearHistoryOpen(true)}
              >
                Clear history
              </button>
            </div>
            <div className={styles.recents}>
              {topRecents.map((thread) => (
                <RecentThreadRow key={thread.id} thread={thread} />
              ))}
            </div>
          </section>
        )}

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
      </div>
    </AsideLayout>
  );
}

function PostLinkList({
  posts,
  hint,
  previewOf,
}: {
  posts: mastodon.v1.Status[];
  hint: (p: mastodon.v1.Status) => string;
  previewOf: (p: mastodon.v1.Status) => string;
}) {
  return (
    <ul className={styles.postList}>
      {posts.map((post) => (
        <li key={post.id} className={styles.postListItem}>
          <Link to={`/thread/${encodeURIComponent(post.id)}`}>
            <span className={styles.postLinkTitle}>{previewOf(post)}</span>
            <span className={styles.postLinkMeta}>{hint(post)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
