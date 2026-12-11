import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, PageHeader, PageHeaderContent } from '@carbon/react';
import { Add } from '@carbon/icons-react';
import { useAuth } from '../context/AuthContext';
import { requireClient } from '../utils/client';
import AsideLayout from '../components/AsideLayout';
import BoardFacts from '../components/BoardFacts';
import GuestReadError from '../components/GuestReadError';
import PageHeading from '../components/PageHeading';
import PaginatedList from '../components/PaginatedList';
import NewTopicModal from '../components/NewTopicModal';
import PinBoardButton from '../components/PinBoardButton';
import SignInButton from '../components/SignInButton';
import SortPills from '../components/SortPills';
import TopicRow from '../components/TopicRow';
import WindowedList from '../components/WindowedList';
import { TOPIC_VIRTUALIZE_THRESHOLD } from '../config';
import {
  useBoardTimeline,
  useLastReply,
  useTagInfo,
  useThreadActivity,
  type BoardFilterOptions,
} from '../hooks/api';
import { useBoardStream } from '../hooks/api/useBoardStream';
import { useWideLayout } from '../hooks/useWideLayout';
import { isReadRefused, signInTo } from '../utils/access';
import { errorMessage } from '../utils/apiErrors';
import { pushToast } from '../utils/toast';
import { sortPosts, type SortKey } from '../utils/sortPosts';
import { recordBoardVisit } from '../utils/boardVisits';
import { displayStatus } from '../utils/status';
import { weeklyUsage, weeklyUsageLabel } from '../utils/tagUsage';
import { qk } from '../hooks/api/queryKeys';
import styles from './Board.module.css';

/** Topic row height in px assumed until a row is measured, and the grid gap between rows. */
const TOPIC_ROW_ESTIMATE = 96;
const TOPIC_ROW_GAP = 10;

export default function Board() {
  const { tag } = useParams<{ tag: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { client, credentials, isGuest } = useAuth();
  const wide = useWideLayout();
  const [sort, setSort] = useState<SortKey>('activity');
  const [composerOpen, setComposerOpen] = useState(false);

  const decodedTag = tag ? decodeURIComponent(tag) : '';

  const allParam = searchParams.get('all');
  const anyParam = searchParams.get('any');
  const noneParam = searchParams.get('none');

  const filterOptions = useMemo<BoardFilterOptions | undefined>(() => {
    const all = allParam ? allParam.split(',').map((t) => t.trim()).filter(Boolean) : undefined;
    const any = anyParam ? anyParam.split(',').map((t) => t.trim()).filter(Boolean) : undefined;
    const none = noneParam ? noneParam.split(',').map((t) => t.trim()).filter(Boolean) : undefined;
    if (!all && !any && !none) return undefined;
    return { all, any, none };
  }, [allParam, anyParam, noneParam]);

  const {
    items: posts,
    isLoading,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useBoardTimeline(decodedTag, filterOptions);

  useBoardStream(decodedTag);

  const activityOf = useThreadActivity();
  const lastReplyOf = useLastReply();
  const sorted = useMemo(() => sortPosts(posts, sort, activityOf), [posts, sort, activityOf]);
  const getItemKey = useCallback((i: number) => sorted[i].id, [sorted]);
  const estimateSize = useCallback(() => TOPIC_ROW_ESTIMATE, []);

  const tagInfoQuery = useTagInfo(decodedTag);
  const tagInfo = tagInfoQuery.data;
  const usage = tagInfo ? weeklyUsage(tagInfo) : null;

  // Clears the Home index's new-topics dot; leaving counts too, so topics that
  // arrived while the board was open are not flagged as new.
  // Visits are a member's read state; a guest browsing must not move them.
  useEffect(() => {
    if (!decodedTag || isGuest) return;
    recordBoardVisit(decodedTag);
    return () => recordBoardVisit(decodedTag);
  }, [decodedTag, isGuest]);

  // A failed tag fetch just hides the Follow button; surface it as a non-blocking toast.
  // A guest's refused fetch is already explained by the board's own error.
  useEffect(() => {
    if (tagInfoQuery.isError && !isGuest) {
      pushToast({
        kind: 'warning',
        title: 'Tag details unavailable',
        subtitle: errorMessage(tagInfoQuery.error, 'Tag metadata could not be loaded.'),
      });
    }
  }, [tagInfoQuery.isError, tagInfoQuery.error, isGuest]);

  const followMutation = useMutation({
    mutationFn: async () => {
      if (!tagInfo) throw new Error('Tag info not loaded');
      return tagInfo.following
        ? requireClient(client).v1.tags.$select(decodedTag).unfollow()
        : requireClient(client).v1.tags.$select(decodedTag).follow();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.tagInfo(decodedTag) });
      queryClient.invalidateQueries({ queryKey: qk.followedTags() });
    },
    onError: (err: unknown) =>
      pushToast({
        kind: 'error',
        title: "Couldn't update tag follow",
        subtitle: errorMessage(err, 'Please try again.'),
      }),
  });

  if (!credentials && !isGuest) {
    return (
      <div className={styles.signedOut}>
        <PageHeading>Not signed in</PageHeading>
        <Button onClick={() => navigate('/')}>Go to sign-in</Button>
      </div>
    );
  }

  const refused = isGuest && isReadRefused(error);

  return (
    <AsideLayout aside={<BoardFacts tag={decodedTag} info={tagInfo} />} label="About this board">
      <div className={styles.page}>
        <PageHeader>
          <PageHeaderContent
            title={
              <>
                #{decodedTag}
                {filterOptions?.all && (
                  <span className={styles.compoundTag}> + #{filterOptions.all.join(' + #')}</span>
                )}
              </>
            }
            pageActions={
              isGuest ? (
                <SignInButton label={signInTo('follow or post')} />
              ) : (
                <>
                  <PinBoardButton tag={decodedTag} />
                  {tagInfo && (
                    <Button
                      kind={tagInfo.following ? 'tertiary' : 'secondary'}
                      size="md"
                      onClick={() => followMutation.mutate()}
                      disabled={followMutation.isPending}
                    >
                      {tagInfo.following ? 'Unfollow tag' : 'Follow tag'}
                    </Button>
                  )}
                  <Button
                    kind="primary"
                    size="md"
                    renderIcon={Add}
                    onClick={() => setComposerOpen(true)}
                  >
                    New topic
                  </Button>
                </>
              )
            }
          >
            {usage && !wide && <p className={styles.usage}>{weeklyUsageLabel(usage)}</p>}
          </PageHeaderContent>
        </PageHeader>

        <div className={styles.toolbar}>
          <SortPills value={sort} onChange={setSort} />
          {filterOptions && (
            <div className={styles.filterRow}>
              <span style={{ fontSize: '0.8125rem', color: 'var(--cds-text-secondary)' }}>
                Filtered by: {[
                  ...(filterOptions.all?.map((t: string) => `all: #${t}`) ?? []),
                  ...(filterOptions.any?.map((t: string) => `any: #${t}`) ?? []),
                  ...(filterOptions.none?.map((t: string) => `not: #${t}`) ?? []),
                ].join(', ')}
              </span>
              <button
                type="button"
                className={styles.clearFilter}
                onClick={() => {
                  const next = new URLSearchParams(searchParams);
                  next.delete('all');
                  next.delete('any');
                  next.delete('none');
                  setSearchParams(next);
                }}
              >
                Clear filter
              </button>
            </div>
          )}
        </div>

        {refused ? (
          <GuestReadError />
        ) : (
          <PaginatedList
            items={posts}
            isLoading={isLoading}
            error={error}
            errorTitle="Failed to load board"
            emptyMessage={`No active topics found in #${decodedTag} yet.`}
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
              gap={TOPIC_ROW_GAP}
              overscan={8}
              renderItem={(i) => (
                <TopicRow
                  post={sorted[i]}
                  hideTag={decodedTag}
                  headingLevel={2}
                  lastReply={lastReplyOf(displayStatus(sorted[i]).id)}
                />
              )}
            />
          </PaginatedList>
        )}

        {!isGuest && (
          <NewTopicModal
            open={composerOpen}
            onClose={() => setComposerOpen(false)}
            tag={decodedTag}
          />
        )}
      </div>
    </AsideLayout>
  );
}
