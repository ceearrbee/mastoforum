import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Breadcrumb,
  BreadcrumbItem,
  Button,
  InlineNotification,
  Loading,
} from '@carbon/react';
import { VolumeMute } from '@carbon/icons-react';
import type { Editor } from 'codemirror';
import type { mastodon } from 'masto';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import AsideLayout from '../components/AsideLayout';
import ConfirmModal from '../components/ConfirmModal';
import ErrorBoundary from '../components/ErrorBoundary';
import GuestReadError from '../components/GuestReadError';
import GuestSignInCard from '../components/GuestSignInCard';
import InitiativeTracker from '../components/InitiativeTracker';
import NewTopicModal from '../components/NewTopicModal';
import PageHeading from '../components/PageHeading';
import PostCard from '../components/PostCard';
import ReplyEditor from '../components/ReplyEditor';
import StatusComposerModal from '../components/StatusComposerModal';
import ShortcutsHelpModal from '../components/ShortcutsHelpModal';
import ThreadFacts from '../components/ThreadFacts';
import ThreadToolbar from '../components/ThreadToolbar';
import WindowedList, { type WindowedListHandle } from '../components/WindowedList';
import { extractInitiative } from '../utils/ttrpg/initiative';
import { errorMessage } from '../utils/apiErrors';
import { displayStatus, statusTitle } from '../utils/status';
import {
  buildFlat,
  buildOrdered,
  collapseSubtrees,
  groupBranches,
  hashPostId,
  type FlatPost,
  type OrderedPost,
  type VisibleOrderedPost,
} from '../utils/thread';
import { isPostCollapsed, setManyPostCollapse, useCollapseMap } from '../utils/collapsedPosts';
import { WATCHED_THREADS_LIMIT } from '../config';
import { toggleWatch, useWatchedEntries } from '../utils/watchedThreads';
import { isMastodonAtLeast, supportsQuotes } from '../utils/instanceConfig';
import { isReadRefused } from '../utils/access';
import { scrollIntoViewMotionSafe } from '../utils/motion';
import { useCurrentUser, useThread } from '../hooks/api';
import { THREAD_VIRTUALIZE_THRESHOLD } from '../config';
import { useWideLayout } from '../hooks/useWideLayout';
import { useThreadKeyboard } from '../hooks/useThreadKeyboard';
import { useThreadReadState } from '../hooks/useThreadReadState';
import styles from './Thread.module.css';

// Per-post boundary fallback: one malformed status renders this compact notice
// instead of crashing the whole thread. Stable module-scope element.
const POST_ERROR_FALLBACK = (
  <InlineNotification
    kind="warning"
    lowContrast
    hideCloseButton
    title="Post unavailable"
    subtitle="This post couldn't be displayed."
  />
);

/** Height in px a post is assumed to have in a windowed list until it is measured. */
const POST_HEIGHT_ESTIMATE = 220;

/**
 * Put the caret in the reply editor (CodeMirror once it has loaded, else the
 * first field) without a second scroll competing with the smooth one.
 */
function focusComposer(composer: HTMLElement): void {
  const cmHost = composer.querySelector<HTMLElement & { CodeMirror?: Editor }>('.CodeMirror');
  const cm = cmHost?.CodeMirror;
  if (cm) {
    cm.getInputField().focus({ preventScroll: true });
    cm.execCommand('goDocEnd');
    return;
  }
  composer.querySelector<HTMLElement>('textarea, input')?.focus({ preventScroll: true });
}

/** The board a topic link came from, carried in router state by TopicRow. */
function fromBoardOf(state: unknown): string | undefined {
  const board = (state as { fromBoard?: unknown } | null)?.fromBoard;
  return typeof board === 'string' && board ? board : undefined;
}

/** The post and every ancestor up to the thread root, for expanding collapsed parents. */
function ancestryOf(postId: string, byId: Map<string, mastodon.v1.Status>): string[] {
  const chain: string[] = [];
  let cur = byId.get(postId);
  while (cur && !chain.includes(cur.id)) {
    chain.push(cur.id);
    cur = cur.inReplyToId ? byId.get(cur.inReplyToId) : undefined;
  }
  return chain;
}

export default function Thread() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const fromBoard = fromBoardOf(location.state);
  const { credentials, isGuest } = useAuth();
  const wide = useWideLayout();
  const { settings, updateSettings } = useSettings();
  const [replyTo, setReplyTo] = useState<mastodon.v1.Status | null>(null);
  const [replyQuote, setReplyQuote] = useState<string | undefined>();
  const startReply = useCallback((post: mastodon.v1.Status | null, quote?: string) => {
    setReplyTo(post);
    setReplyQuote(quote);
  }, []);
  const [editTarget, setEditTarget] = useState<mastodon.v1.Status | null>(null);
  // editTarget stays set while the panel is closed so an abandoned edit keeps
  // its draft (the composer reseeds only when editedAt changes); editOpen
  // alone toggles the panel.
  const [editOpen, setEditOpen] = useState(false);
  // Where focus returns when the edit panel closes; set when an edit starts.
  const editLauncherRef = useRef<HTMLElement | null>(null);
  const [quoteTarget, setQuoteTarget] = useState<mastodon.v1.Status | null>(null);
  const [postToDelete, setPostToDelete] = useState<mastodon.v1.Status | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  // Registry of rendered post <article> elements, keyed by (display) id, so
  // keyboard nav and scroll-to-unread can focus/scroll them without querying
  // the DOM.
  const postEls = useRef(new Map<string, HTMLElement>());
  const listRef = useRef<WindowedListHandle>(null);
  // Post that j/k or "Next unread" is moving to while a windowed list mounts it.
  const pendingFocusRef = useRef<string | null>(null);
  // Latest scrollToPost, for callbacks that run a frame or two after they were made.
  const scrollToPostRef = useRef<(postId: string, align: 'start' | 'center') => boolean>(
    () => false,
  );

  const { data: currentUser } = useCurrentUser();

  const {
    threadData,
    isLoading,
    error,
    actionError,
    setActionError,
    handleAction,
    muteMutation,
    deleteMutation,
    syncRemoteMutation,
    isFetchingRemoteReplies,
  } = useThread(id, {
    onRootDeleted: (post) => {
      const board = fromBoard ?? post.tags[0]?.name;
      navigate(board ? `/board/${encodeURIComponent(board)}` : '/');
    },
  });

  // A link to a reply opens the whole thread at its root, scrolled to that reply.
  const rootId = threadData?.ancestors[0]?.id;
  useEffect(() => {
    if (!rootId || !id) return;
    navigate(
      { pathname: `/thread/${encodeURIComponent(rootId)}`, hash: `#post-${encodeURIComponent(id)}` },
      { replace: true, state: location.state },
    );
  }, [rootId, id, navigate, location.state]);

  const flat: FlatPost[] = useMemo(
    () =>
      threadData
        ? buildFlat(threadData.ancestors, threadData.mainPost, threadData.descendants)
        : [],
    [threadData],
  );
  const tree: OrderedPost[] = useMemo(
    () =>
      threadData
        ? buildOrdered(threadData.ancestors, threadData.mainPost, threadData.descendants)
        : [],
    [threadData],
  );

  const initiativeEntries = useMemo(() => {
    if (!settings.tabletopTools || !threadData) return [];
    return extractInitiative([
      ...threadData.ancestors,
      threadData.mainPost,
      ...threadData.descendants,
    ]);
  }, [settings.tabletopTools, threadData]);

  const collapseMap = useCollapseMap();

  // Tree view folds a collapsed post's whole subtree away; flat view keeps its
  // chronological order, so only the collapsed post itself shrinks there.
  const visibleTree: VisibleOrderedPost[] = useMemo(
    () => collapseSubtrees(tree, (p) => isPostCollapsed(collapseMap, p.id, false)),
    [tree, collapseMap],
  );

  const byId = useMemo(() => {
    const map = new Map<string, mastodon.v1.Status>();
    if (threadData) {
      for (const p of [
        ...threadData.ancestors,
        threadData.mainPost,
        ...threadData.descendants,
      ]) {
        map.set(p.id, p);
      }
    }
    return map;
  }, [threadData]);

  const setPostEl = useCallback(
    (postId: string) => (el: HTMLElement | null) => {
      if (!el) {
        postEls.current.delete(postId);
        return;
      }
      postEls.current.set(postId, el);
      if (pendingFocusRef.current === postId) {
        pendingFocusRef.current = null;
        el.focus();
      }
    },
    [],
  );

  /** Focus a post as soon as a windowed list mounts it; give up if it never does. */
  const focusWhenMounted = useCallback((postId: string) => {
    pendingFocusRef.current = postId;
    setTimeout(() => {
      if (pendingFocusRef.current === postId) pendingFocusRef.current = null;
    }, 1000);
  }, []);

  /** Expand a post's collapsed ancestors, scroll it to the centre and highlight it. */
  const revealPost = useCallback(
    (postId: string, focus: boolean) => {
      setManyPostCollapse(ancestryOf(postId, byId), 'expanded');
      // Two frames: one for the collapse re-render, one for layout.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const el = postEls.current.get(postId);
          if (el) {
            if (focus) el.focus({ preventScroll: true });
            scrollIntoViewMotionSafe(el, { block: 'center' });
          } else if (scrollToPostRef.current(postId, 'center') && focus) {
            focusWhenMounted(postId);
          }
          setHighlightId(postId);
          setTimeout(() => setHighlightId(null), 2500);
        }),
      );
    },
    [byId, focusWhenMounted],
  );

  const { unreadCount, unreadIds, jumpToNextUnread, markAllRead } = useThreadReadState({
    threadData,
    signedIn: !!credentials,
    hash: location.hash,
    byId,
    revealPost,
  });

  const scrollToComposer = useCallback(() => {
    const composer = composerRef.current;
    if (!composer) return;
    scrollIntoViewMotionSafe(composer, { block: 'start' });
    focusComposer(composer);
  }, []);

  // Watching is keyed by the root, so a reply permalink toggles its whole thread.
  const watchedEntries = useWatchedEntries();
  const watchId = rootId ?? threadData?.mainPost.id;

  // Bring the composer into view whenever a reply target is set (Reply button or `r`).
  useEffect(() => {
    if (replyTo) scrollToComposer();
  }, [replyTo, scrollToComposer]);

  const visiblePosts = useMemo<mastodon.v1.Status[]>(() => {
    const view = settings.threadView;
    return view === 'flat' ? flat.map((f) => f.post) : visibleTree.map((o) => o.post);
  }, [flat, visibleTree, settings.threadView]);

  const visiblePostIds = useMemo(
    () => visiblePosts.map((p) => displayStatus(p).id),
    [visiblePosts],
  );

  const flatView = settings.threadView === 'flat';

  // Tree view windows whole top-level branches, so a post's list item is its branch.
  const branches = useMemo(() => groupBranches(visibleTree), [visibleTree]);

  const listIndexById = useMemo(() => {
    const map = new Map<string, number>();
    if (flatView) {
      visiblePostIds.forEach((postId, i) => map.set(postId, i));
    } else {
      branches.forEach(({ start, end }, b) => {
        for (let i = start; i < end; i++) map.set(visiblePostIds[i], b);
      });
    }
    return map;
  }, [flatView, visiblePostIds, branches]);

  const getItemKey = useCallback(
    (item: number) =>
      flatView ? flat[item].post.id : visibleTree[branches[item].start].post.id,
    [flatView, flat, visibleTree, branches],
  );
  const estimateItemSize = useCallback(
    (item: number) =>
      (flatView ? 1 : branches[item].end - branches[item].start) * POST_HEIGHT_ESTIMATE,
    [flatView, branches],
  );

  /**
   * Scroll a post into view. In a windowed list the post may not be mounted, so
   * mount it first; returns false when there is nothing to scroll to.
   */
  const scrollToPost = (postId: string, align: 'start' | 'center'): boolean => {
    const el = postEls.current.get(postId);
    if (el) {
      scrollIntoViewMotionSafe(el, { block: align });
      return true;
    }
    const index = listIndexById.get(postId);
    if (index === undefined || !listRef.current?.virtualized) return false;
    listRef.current.scrollToIndex(index, { align });
    return true;
  };
  useEffect(() => {
    scrollToPostRef.current = scrollToPost;
  });

  // The browser's own anchor jump can't reach a post a windowed list hasn't
  // mounted, so follow #post-<id> links and history moves to one. The arrival
  // hash is handled with the first-unread jump above.
  const threadId = threadData?.mainPost.id;
  useEffect(() => {
    if (!threadId) return;
    const jump = (hash: string) => {
      const postId = hashPostId(hash);
      if (postId && listRef.current?.virtualized && !postEls.current.has(postId)) {
        revealPost(postId, false);
      }
    };
    const onClick = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest('a[href^="#post-"]') : null;
      if (link) jump(link.getAttribute('href') ?? '');
    };
    const onHashChange = () => jump(window.location.hash);
    document.addEventListener('click', onClick);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      document.removeEventListener('click', onClick);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [threadId, revealPost]);

  const allCollapsed =
    visiblePosts.length > 0 &&
    visiblePosts.every((p) => isPostCollapsed(collapseMap, p.id, false));

  const toggleCollapseAll = useCallback(() => {
    // Collapse-all only needs the roots in tree view (their subtrees fold with
    // them), but writing every id keeps flat and tree view in agreement.
    const ids = (settings.threadView === 'flat' ? flat.map((f) => f.post) : tree.map((o) => o.post))
      .map((p) => p.id);
    setManyPostCollapse(ids, allCollapsed ? 'expanded' : 'collapsed');
  }, [allCollapsed, flat, tree, settings.threadView]);

  useThreadKeyboard({
    postEls,
    visiblePosts,
    visiblePostIds,
    isGuest,
    jumpToNextUnread,
    toggleCollapseAll,
    scrollToPost,
    focusWhenMounted,
    startReply,
    scrollToComposer,
    openShortcutsHelp: () => setShortcutsOpen(true),
  });

  if (!credentials && !isGuest) {
    return (
      <div className={styles.signedOut}>
        <PageHeading>Not signed in</PageHeading>
        <Button onClick={() => navigate('/')}>Go to sign-in</Button>
      </div>
    );
  }

  const mainTag = fromBoard ?? threadData?.mainPost.tags[0]?.name;
  const headline = threadData ? statusTitle(threadData.mainPost) : '';
  const postCount = flat.length;
  const view = settings.threadView;
  const quoteEnabled = !isGuest && supportsQuotes();
  const refused = isGuest && isReadRefused(error);
  const renderCard = (
    post: mastodon.v1.Status,
    index: number,
    layout: { quoteOf?: mastodon.v1.Status; depth?: number; hiddenReplies?: number },
  ) => {
    const displayId = displayStatus(post).id;
    return (
      <ErrorBoundary key={post.id} fallback={POST_ERROR_FALLBACK}>
        <PostCard
          ref={setPostEl(displayId)}
          tabIndex={-1}
          highlighted={highlightId === displayId}
          post={post}
          index={index}
          {...layout}
          ownAccountId={currentUser?.id}
          onAction={handleAction}
          onReplyClick={isGuest ? undefined : startReply}
          onEditClick={(status) => {
            editLauncherRef.current =
              postEls.current.get(displayStatus(status).id) ?? composerRef.current;
            setEditTarget(status);
            setEditOpen(true);
          }}
          onDeleteClick={setPostToDelete}
          onQuoteClick={quoteEnabled ? setQuoteTarget : undefined}
          readOnly={isGuest}
        />
      </ErrorBoundary>
    );
  };
  // One list item is a post in flat view and a whole top-level branch in tree view.
  const renderItem = (item: number): ReactNode => {
    if (flatView) {
      const { post, quoteOf } = flat[item];
      return renderCard(post, item, { quoteOf });
    }
    const { start, end } = branches[item];
    return visibleTree.slice(start, end).map(({ post, depth, hiddenReplies, index }, offset) => {
      const prev = start + offset > 0 ? visibleTree[start + offset - 1].post : null;
      const quoteOf =
        post.inReplyToId && (!prev || prev.id !== post.inReplyToId)
          ? byId.get(post.inReplyToId)
          : undefined;
      return renderCard(post, index, { quoteOf, depth, hiddenReplies });
    });
  };
  const watching = watchId !== undefined && watchedEntries.some((e) => e.id === watchId);
  const watchDisabledReason =
    !watching && watchedEntries.length >= WATCHED_THREADS_LIMIT
      ? `Unwatch a thread first (${WATCHED_THREADS_LIMIT} max)`
      : undefined;
  const watchToggle = threadData
    ? () => {
        if (watchId) toggleWatch(watchId, statusTitle(threadData.ancestors[0] ?? threadData.mainPost));
      }
    : undefined;
  // The side column carries Watch on wide screens, so the toolbar drops it there.
  const toolbarWatch = isGuest || wide ? undefined : watchToggle;
  const asideFacts = threadData ? (
    <ThreadFacts
      data={threadData}
      board={mainTag}
      watching={watching}
      onToggleWatch={isGuest ? undefined : watchToggle}
      watchDisabledReason={watchDisabledReason}
    />
  ) : null;

  return (
    <AsideLayout aside={asideFacts} label="Thread facts">
      <div className={styles.page}>
        <Breadcrumb noTrailingSlash className={styles.crumb}>
          <BreadcrumbItem>
            <Link to="/">Home</Link>
          </BreadcrumbItem>
          {mainTag && (
            <BreadcrumbItem>
              <Link to={`/board/${encodeURIComponent(mainTag)}`}>#{mainTag}</Link>
            </BreadcrumbItem>
          )}
          <BreadcrumbItem isCurrentPage>{threadData ? headline : 'Loading…'}</BreadcrumbItem>
        </Breadcrumb>

        <div className={styles.titleRow}>
          {threadData && (
            <PageHeading>{statusTitle(threadData.mainPost)}</PageHeading>
          )}
          {threadData && !isGuest && (
            <Button
              kind="ghost"
              size="sm"
              renderIcon={VolumeMute}
              onClick={() => muteMutation.mutate()}
              disabled={muteMutation.isPending}
              className={threadData.mainPost.muted ? styles.muted : undefined}
            >
              {threadData.mainPost.muted ? 'Unmute thread' : 'Mute thread'}
            </Button>
          )}
        </div>

        {threadData && (
          <ThreadToolbar
            postCount={postCount}
            view={view}
            onViewChange={(v) => updateSettings({ threadView: v })}
            onJumpToReply={isGuest ? undefined : scrollToComposer}
            unreadCount={unreadCount}
            onMarkRead={isGuest ? undefined : markAllRead}
            newCount={unreadIds.length}
            onNextUnread={jumpToNextUnread}
            allCollapsed={allCollapsed}
            onToggleCollapseAll={toggleCollapseAll}
            watching={watching}
            onToggleWatch={toolbarWatch}
            watchDisabledReason={watchDisabledReason}
            // Mastodon 4.4+ fetches remote replies itself when the context loads;
            // the older fallback searches as the signed-in user, so guests get none.
            onSyncRemote={
              isGuest || isMastodonAtLeast(4, 4) ? undefined : () => syncRemoteMutation?.mutate()
            }
            isSyncingRemote={(syncRemoteMutation?.isPending ?? false) || isFetchingRemoteReplies}
          />
        )}

        {initiativeEntries.length > 0 && (
          <InitiativeTracker entries={initiativeEntries} />
        )}

        {isLoading && <Loading description="Loading thread" withOverlay={false} />}

        {refused && <GuestReadError />}

        {error && !refused && (
          <InlineNotification
            kind="error"
            title="Failed to load thread"
            subtitle={errorMessage(error)}
            lowContrast
            hideCloseButton
          />
        )}

        {actionError && (
          <InlineNotification
            kind="error"
            title="Action failed"
            subtitle={actionError}
            lowContrast
            onCloseButtonClick={() => setActionError(null)}
          />
        )}

        {threadData && (
          <WindowedList
            ref={listRef}
            className={styles.posts}
            virtualize={visiblePosts.length > THREAD_VIRTUALIZE_THRESHOLD}
            count={flatView ? flat.length : branches.length}
            getItemKey={getItemKey}
            estimateSize={estimateItemSize}
            overscan={4}
            renderItem={renderItem}
          />
        )}

        <div
          ref={composerRef}
          tabIndex={-1}
          data-testid="composer-launcher"
        >
          {isGuest ? (
            <GuestSignInCard action="reply" />
          ) : (
            <ReplyEditor
              threadId={id!}
              rootVisibility={threadData?.mainPost.visibility}
              replyTo={replyTo}
              quote={replyQuote}
              onClearReplyTo={() => startReply(null)}
            />
          )}
        </div>

        {quoteTarget && (
          <NewTopicModal
            open
            onClose={() => setQuoteTarget(null)}
            tag={mainTag}
            quote={quoteTarget}
          />
        )}

        {editTarget && (
          <StatusComposerModal
            open={editOpen}
            onClose={() => setEditOpen(false)}
            mode={{ kind: 'edit', status: editTarget }}
            launcherRef={editLauncherRef}
          />
        )}

        <ShortcutsHelpModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

        <ConfirmModal
          open={postToDelete !== null}
          heading="Delete post"
          primaryText="Delete"
          danger
          onConfirm={() => {
            if (postToDelete) deleteMutation.mutate(postToDelete);
          }}
          onClose={() => setPostToDelete(null)}
        >
          This post will be permanently deleted. This cannot be undone.
        </ConfirmModal>
      </div>
    </AsideLayout>
  );
}
