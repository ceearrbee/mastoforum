import { useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useNotificationsList } from '../hooks/api';
import { useMarker } from '../hooks/api/useMarker';
import { useSeenRows } from '../hooks/useSeenRows';
import AvatarChip from '../components/AvatarChip';
import PageHeading from '../components/PageHeading';
import PaginatedList from '../components/PaginatedList';
import { PillGroup } from '../components/SortPills';
import {
  NOTIFICATION_FILTERS,
  describeRow,
  filterByKey,
  type NotificationRow,
} from '../utils/notifications';
import { NOTIFICATION_PREVIEW_CHARS, previewText } from '../utils/status';
import { relativeTime } from '../utils/time';
import styles from './Notifications.module.css';

const MAX_AVATARS = 5;

function rowLink(row: NotificationRow): string {
  if (row.status) return `/thread/${encodeURIComponent(row.status.id)}`;
  const account = row.accounts[0];
  return account ? `/@${encodeURIComponent(account.acct)}` : '/notifications';
}

function NotificationItem({ row }: { row: NotificationRow }) {
  const { names, action } = describeRow(row);
  const [latest] = row.accounts;
  return (
    <li data-seen-id={row.latestId} className={styles.item}>
      <Link to={rowLink(row)} className={styles.link}>
        {latest ? <AvatarChip account={latest} size="md" /> : <span />}
        <div className={styles.body}>
          {row.accounts.length > 1 && (
            <div className={styles.avatars}>
              {row.accounts.slice(0, MAX_AVATARS).map((a) => (
                <AvatarChip key={a.id} account={a} size="sm" />
              ))}
            </div>
          )}
          <p className={styles.label}>
            {names && <strong>{names}</strong>}
            {names && ' '}
            <span className={styles.verb}>{action}</span>
            {row.createdAt && <span className={styles.time}> · {relativeTime(row.createdAt)}</span>}
          </p>
          {row.status && (
            <p className={styles.preview}>{previewText(row.status, NOTIFICATION_PREVIEW_CHARS)}</p>
          )}
        </div>
      </Link>
    </li>
  );
}

export default function Notifications() {
  const { credentials } = useAuth();
  const [params, setParams] = useSearchParams();
  const filter = filterByKey(params.get('type'));

  const { items, isLoading, error, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useNotificationsList(filter);

  // The marker clears the header badge here and on the user's other devices.
  const { advance: markRead } = useMarker('notifications');
  // A marker is one id, so only the unfiltered list may move it; a filtered view
  // would mark favourites and boosts it never showed.
  const listRef = useRef<HTMLUListElement>(null);
  useSeenRows(listRef, items, markRead, filter.key === 'all');

  if (!credentials) {
    return (
      <div className={styles.page}>
        <PageHeading className={styles.heading}>Notifications</PageHeading>
        <p className={styles.empty}>Sign in to see notifications.</p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <PageHeading className={styles.heading}>Notifications</PageHeading>
      <PillGroup
        label="Filter notifications"
        options={NOTIFICATION_FILTERS.map(({ key, label }) => ({ key, label }))}
        value={filter.key}
        onChange={(key) => setParams(key === 'all' ? {} : { type: key }, { replace: true })}
      />
      <PaginatedList
        items={items}
        isLoading={isLoading}
        error={error}
        errorTitle="Failed to load notifications"
        emptyMessage={filter.key === 'all' ? 'No notifications yet.' : 'No notifications of this kind.'}
        emptyClassName={styles.empty}
        skeletonRows={6}
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        fetchNextPage={fetchNextPage}
      >
        <ul ref={listRef} className={styles.list}>
          {items.map((row) => (
            <NotificationItem key={row.key} row={row} />
          ))}
        </ul>
      </PaginatedList>
    </div>
  );
}
