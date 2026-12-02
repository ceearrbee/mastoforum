import { Button } from '@carbon/react';
import {
  Checkmark,
  ChevronDown,
  CollapseAll,
  ExpandAll,
  JumpLink,
  Renew,
  View,
  ViewFilled,
} from '@carbon/icons-react';
import type { ThreadView } from '../context/SettingsContext';
import styles from './ThreadToolbar.module.css';

interface Props {
  postCount: number;
  view: ThreadView;
  onViewChange: (view: ThreadView) => void;
  /** Omitted for guests, who have no reply form to jump to. */
  onJumpToReply?: () => void;
  unreadCount: number;
  /** Omitted for guests, who keep no read state. */
  onMarkRead?: () => void;
  /** Replies new since the last visit, walked by "Next unread". */
  newCount: number;
  onNextUnread: () => void;
  /** True when every post in view is collapsed, so the button offers "Expand all". */
  allCollapsed: boolean;
  onToggleCollapseAll: () => void;
  /** Whether the thread is on the watch list shown in the left rail. */
  watching?: boolean;
  /** Omitted where the button does not apply: guests, and wide screens where the side column has it. */
  onToggleWatch?: () => void;
  /** When set, Watch is disabled and shows this as its tooltip (the watch list is full). */
  watchDisabledReason?: string;
  onSyncRemote?: () => void;
  isSyncingRemote?: boolean;
}

export default function ThreadToolbar({
  postCount,
  view,
  onViewChange,
  onJumpToReply,
  unreadCount,
  onMarkRead,
  newCount,
  onNextUnread,
  allCollapsed,
  onToggleCollapseAll,
  watching = false,
  onToggleWatch,
  watchDisabledReason,
  onSyncRemote,
  isSyncingRemote,
}: Props) {
  return (
    <div className={styles.toolbar} role="toolbar" aria-label="Thread view controls">
      <div className={styles.meta}>
        {postCount} {postCount === 1 ? 'post' : 'posts'}
      </div>
      <div className={styles.right}>
        {/* eslint-disable-next-line jsx-a11y/prefer-tag-over-role */}
        <div className={styles.viewToggle} role="group" aria-label="Thread view">
          <button
            type="button"
            className={styles.viewPill}
            aria-pressed={view === 'flat'}
            onClick={() => onViewChange('flat')}
          >
            Flat
          </button>
          <button
            type="button"
            className={styles.viewPill}
            aria-pressed={view === 'tree'}
            onClick={() => onViewChange('tree')}
          >
            Tree
          </button>
        </div>
        <Button
          kind="ghost"
          size="sm"
          renderIcon={allCollapsed ? ExpandAll : CollapseAll}
          onClick={onToggleCollapseAll}
        >
          {allCollapsed ? 'Expand all' : 'Collapse all'}
        </Button>
        {newCount > 0 && (
          <Button
            kind="ghost"
            size="sm"
            renderIcon={JumpLink}
            onClick={onNextUnread}
            title="Jump to the next new reply (n)"
          >
            Next unread ({newCount})
          </Button>
        )}
        {onMarkRead && (
          <Button
            kind="ghost"
            size="sm"
            renderIcon={Checkmark}
            disabled={unreadCount === 0}
            onClick={onMarkRead}
          >
            {unreadCount === 0 ? 'All read' : 'Mark read'}
          </Button>
        )}
        {onToggleWatch && (
          <Button
            kind="ghost"
            size="sm"
            renderIcon={watching ? ViewFilled : View}
            aria-pressed={watching}
            onClick={onToggleWatch}
            disabled={watchDisabledReason !== undefined}
            title={
              watchDisabledReason ??
              (watching ? 'Stop watching this thread' : 'Watch this thread in the left rail')
            }
          >
            Watch
          </Button>
        )}
        {onSyncRemote && (
          <Button
            kind="ghost"
            size="sm"
            renderIcon={Renew}
            disabled={isSyncingRemote}
            onClick={onSyncRemote}
            title="Fetch missing federated replies from origin server"
          >
            {isSyncingRemote ? 'Syncing…' : 'Sync'}
          </Button>
        )}
        {onJumpToReply && (
          <Button kind="ghost" size="sm" renderIcon={ChevronDown} onClick={onJumpToReply}>
            Reply
          </Button>
        )}
      </div>
    </div>
  );
}
