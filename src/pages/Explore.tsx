import { Link } from 'react-router-dom';
import { Button, InlineLoading, InlineNotification } from '@carbon/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useAuth } from '../context/AuthContext';
import { useFollowedTags, useTrendingTags } from '../hooks/api';
import { requireClient } from '../utils/client';
import { errorMessage } from '../utils/apiErrors';
import { pushToast } from '../utils/toast';
import { isReadRefused } from '../utils/access';
import { weeklyUsage, weeklyUsageLabel } from '../utils/tagUsage';
import GuestReadError from '../components/GuestReadError';
import PageHeading from '../components/PageHeading';
import { qk } from '../hooks/api/queryKeys';
import styles from './Explore.module.css';

/** The API maximum for one page of trending tags. */
const EXPLORE_TAG_LIMIT = 20;

interface RowProps {
  tag: mastodon.v1.Tag;
  following: boolean;
  /** Visitors browsing as guests can read the list but not follow. */
  canFollow: boolean;
}

function TrendingTagRow({ tag, following, canFollow }: RowProps) {
  const { client } = useAuth();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async () => {
      const target = requireClient(client).v1.tags.$select(tag.name);
      return following ? await target.unfollow() : await target.follow();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.followedTags() });
      void queryClient.invalidateQueries({ queryKey: qk.tagInfo(tag.name) });
      void queryClient.invalidateQueries({ queryKey: qk.trendingTagsAll() });
    },
    onError: (err: unknown) =>
      pushToast({
        kind: 'error',
        title: `Couldn't ${following ? 'unfollow' : 'follow'} #${tag.name}`,
        subtitle: errorMessage(err, 'Please try again.'),
      }),
  });

  const usage = weeklyUsage(tag);

  return (
    <li className={styles.item}>
      <div className={styles.info}>
        <Link to={`/board/${encodeURIComponent(tag.name)}`} className={styles.tag}>
          #{tag.name}
        </Link>
        {usage && <span className={styles.usage}>{weeklyUsageLabel(usage)}</span>}
      </div>
      {canFollow && (
        <Button
          kind={following ? 'tertiary' : 'secondary'}
          size="sm"
          disabled={mutation.isPending}
          aria-label={`${following ? 'Unfollow' : 'Follow'} #${tag.name}`}
          onClick={() => mutation.mutate()}
        >
          {following ? 'Unfollow' : 'Follow'}
        </Button>
      )}
    </li>
  );
}

/** Trending hashtags as boards: usage counts, a link into each board, and follow buttons. */
export default function Explore() {
  const { credentials, isGuest } = useAuth();
  const trending = useTrendingTags(EXPLORE_TAG_LIMIT);
  const followedTags = useFollowedTags();

  if (!credentials && !isGuest) {
    return (
      <div className={styles.page}>
        <PageHeading className={styles.heading}>Explore</PageHeading>
        <p className={styles.empty}>Sign in to explore trending tags.</p>
      </div>
    );
  }

  // The follow list is the source of truth once loaded; the trend entry's own
  // `following` flag only covers the moment before that.
  const followedNames = followedTags.data
    ? new Set(followedTags.data.map((t) => t.name.toLowerCase()))
    : null;
  const isFollowing = (tag: mastodon.v1.Tag) =>
    followedNames ? followedNames.has(tag.name.toLowerCase()) : !!tag.following;

  const tags = trending.data ?? [];

  return (
    <div className={styles.page}>
      <PageHeading className={styles.heading}>Explore</PageHeading>
      <p className={styles.lede}>
        Tags picking up activity on your instance. Each one is a board
        {credentials ? '; follow it to keep it in your sidebar.' : '.'}
      </p>

      <section aria-labelledby="explore-tags-heading" className={styles.section}>
        <h2 id="explore-tags-heading" className={styles.subheading}>
          Trending tags
        </h2>
        {trending.isLoading ? (
          <InlineLoading description="Loading trends…" />
        ) : trending.error && isGuest && isReadRefused(trending.error) ? (
          <GuestReadError />
        ) : trending.error ? (
          <InlineNotification
            kind="error"
            title="Couldn't load trending tags"
            subtitle={errorMessage(trending.error)}
            lowContrast
            hideCloseButton
          />
        ) : tags.length === 0 ? (
          <p className={styles.empty}>
            Nothing is trending yet. Your instance may have trends turned off.
          </p>
        ) : (
          <ol className={styles.list}>
            {tags.map((tag) => (
              <TrendingTagRow
                key={tag.name}
                tag={tag}
                following={isFollowing(tag)}
                canFollow={!!credentials}
              />
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
