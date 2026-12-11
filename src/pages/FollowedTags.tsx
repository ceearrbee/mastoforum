import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, ContainedListItem } from '@carbon/react';
import type { mastodon } from 'masto';
import { useAuth } from '../context/AuthContext';
import { useFeaturedTagActions, useFeaturedTags, useFollowedTagsList } from '../hooks/api';
import PageHeading from '../components/PageHeading';
import PaginatedList from '../components/PaginatedList';
import RowList from '../components/RowList';
import { errorMessage } from '../utils/apiErrors';
import { requireClient } from '../utils/client';
import { pushToast } from '../utils/toast';
import { qk } from '../hooks/api/queryKeys';
import styles from './FollowedTags.module.css';

interface RowProps {
  tag: mastodon.v1.Tag;
  /** Id of this tag's entry in the user's featured tags, when it is pinned. */
  featuredId: string | undefined;
  pinPending: boolean;
  onPin: (name: string) => void;
  onUnpin: (id: string) => void;
}

function TagRow({ tag, featuredId, pinPending, onPin, onUnpin }: RowProps) {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  const unfollow = useMutation({
    mutationFn: () => requireClient(client).v1.tags.$select(tag.name).unfollow(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.followedTagsList() });
      queryClient.invalidateQueries({ queryKey: qk.followedTags() });
      queryClient.invalidateQueries({ queryKey: qk.tagInfo(tag.name) });
    },
    onError: (err) =>
      pushToast({
        kind: 'error',
        title: `Failed to unfollow #${tag.name}`,
        subtitle: errorMessage(err),
      }),
  });

  return (
    <ContainedListItem
      action={
        <div className={styles.actions}>
          <Button
            kind="ghost"
            size="sm"
            disabled={pinPending}
            aria-label={
              featuredId ? `Unpin #${tag.name} from profile` : `Pin #${tag.name} to profile`
            }
            onClick={() => (featuredId ? onUnpin(featuredId) : onPin(tag.name))}
          >
            {featuredId ? 'Unpin' : 'Pin'}
          </Button>
          <Button
            kind="tertiary"
            size="sm"
            disabled={unfollow.isPending}
            aria-label={`Unfollow #${tag.name}`}
            onClick={() => unfollow.mutate()}
          >
            Unfollow
          </Button>
        </div>
      }
    >
      <Link to={`/board/${encodeURIComponent(tag.name)}`} className={styles.name}>
        #{tag.name}
      </Link>
    </ContainedListItem>
  );
}

export default function FollowedTags() {
  const { credentials } = useAuth();
  const { items, isLoading, error, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useFollowedTagsList();
  const { data: featured = [] } = useFeaturedTags();
  const { pin, unpin } = useFeaturedTagActions((err, action) =>
    pushToast({
      kind: 'error',
      title: action === 'pin' ? 'Failed to pin tag' : 'Failed to unpin tag',
      subtitle: errorMessage(err),
    }),
  );

  const featuredIds = useMemo(
    () => new Map(featured.map((f) => [f.name.toLowerCase(), f.id])),
    [featured],
  );

  if (!credentials) {
    return (
      <div className={styles.page}>
        <PageHeading>Followed tags</PageHeading>
        <p className={styles.empty}>Sign in to manage followed tags.</p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <PageHeading>Followed tags</PageHeading>
      <p className={styles.hint}>Pinned tags are listed on your profile.</p>

      <PaginatedList
        items={items}
        isLoading={isLoading}
        error={error}
        errorTitle="Failed to load followed tags"
        emptyMessage="You are not following any tags."
        emptyClassName={styles.empty}
        skeletonRows={4}
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        fetchNextPage={fetchNextPage}
      >
        <RowList
          items={items}
          renderItem={(tag) => (
            <TagRow
              key={tag.name}
              tag={tag}
              featuredId={featuredIds.get(tag.name.toLowerCase())}
              pinPending={pin.isPending || unpin.isPending}
              onPin={(name) => pin.mutate(name)}
              onUnpin={(id) => unpin.mutate(id)}
            />
          )}
        />
      </PaginatedList>
    </div>
  );
}
