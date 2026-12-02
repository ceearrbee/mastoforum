import { Link } from 'react-router-dom';
import type { mastodon } from 'masto';
import { BOARD_INDEX_LIMIT, useBoardIndex } from '../hooks/api/useBoardIndex';
import { boardHasNews, useBoardVisits } from '../utils/boardVisits';
import { statusTitle } from '../utils/status';
import { relativeTime } from '../utils/time';
import TagPill from './TagPill';
import VisuallyHidden from './VisuallyHidden';
import styles from './BoardIndex.module.css';

interface Props {
  tags: mastodon.v1.Tag[];
}

/** Followed boards as a forum index: activity today, newest topic, and a new-topics dot. */
export default function BoardIndex({ tags }: Props) {
  const entries = useBoardIndex(tags);
  const visits = useBoardVisits();
  const rest = tags.slice(BOARD_INDEX_LIMIT);

  return (
    <>
      <ul className={styles.list}>
        {entries.map(({ tag, usesToday, newestTopic, isLoading }) => {
          const news = boardHasNews(visits, tag.name, newestTopic?.createdAt);
          const boardPath = `/board/${encodeURIComponent(tag.name)}`;
          return (
            <li key={tag.name} className={styles.row}>
              <span className={news ? styles.dot : styles.noDot} aria-hidden="true" />
              <div className={styles.board}>
                <Link to={boardPath} className={styles.boardName}>
                  #{tag.name}
                </Link>
                {news && <VisuallyHidden> (new topics)</VisuallyHidden>}
                <span className={styles.today}>
                  {usesToday} {usesToday === 1 ? 'post' : 'posts'} today
                </span>
              </div>
              <div className={styles.newest}>
                {newestTopic ? (
                  <>
                    <Link
                      to={`/thread/${encodeURIComponent(newestTopic.id)}`}
                      state={{ fromBoard: tag.name }}
                      className={styles.topicTitle}
                    >
                      {statusTitle(newestTopic)}
                    </Link>
                    <span className={styles.topicMeta}>
                      @{newestTopic.account.acct} · {relativeTime(newestTopic.createdAt)}
                    </span>
                  </>
                ) : (
                  <span className={styles.topicMeta}>{isLoading ? 'Loading…' : 'No topics yet'}</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {rest.length > 0 && (
        <div className={styles.more}>
          {rest.map((tag) => (
            <TagPill key={tag.name} name={tag.name} />
          ))}
        </div>
      )}
    </>
  );
}
