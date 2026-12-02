import { Link } from 'react-router-dom';
import { InlineLoading, InlineNotification } from '@carbon/react';
import { errorMessage } from '../utils/apiErrors';
import { isReadRefused } from '../utils/access';
import { useTrends } from '../hooks/api';
import { ALL_TREND_PARTS, type TrendPart } from '../hooks/api/useTrends';
import TagPill from './TagPill';
import TopicRow from './TopicRow';
import LinkCard from './LinkCard';
import styles from './TrendingPanel.module.css';

interface Props {
  /** Which groups to show; all three by default. A side column takes just the tags. */
  parts?: readonly TrendPart[];
}

/** Home discovery: trending tags/posts/links; hidden when the instance exposes none. */
export default function TrendingPanel({ parts = ALL_TREND_PARTS }: Props) {
  const { tags, statuses, links } = useTrends(parts);
  const show = (part: TrendPart) => parts.includes(part);

  const loading =
    (show('tags') && tags.isLoading) ||
    (show('posts') && statuses.isLoading) ||
    (show('links') && links.isLoading);
  const firstError =
    (show('tags') ? tags.error : null) ??
    (show('posts') ? statuses.error : null) ??
    (show('links') ? links.error : null);
  const tagList = show('tags') ? (tags.data ?? []) : [];
  const statusList = show('posts') ? (statuses.data ?? []) : [];
  const linkList = show('links') ? (links.data ?? []) : [];
  const empty = tagList.length === 0 && statusList.length === 0 && linkList.length === 0;

  const title = parts.length === 1 && parts[0] === 'tags' ? 'Trending tags' : 'Trending';

  // Once settled with nothing to show, render nothing (vanilla instances with
  // trends disabled, or a fresh instance with no activity yet).
  // A server that hides trends from visitors (401/403/422) just has none to show.
  if (!loading && empty && (!firstError || isReadRefused(firstError))) return null;

  return (
    <section className={styles.panel} aria-label={title}>
      <h2 className={styles.heading}>{title}</h2>

      {loading && empty ? (
        <InlineLoading description="Loading trends…" />
      ) : (
        <>
          {firstError && (
            <InlineNotification
              kind="warning"
              title="Some trends are unavailable"
              subtitle={errorMessage(firstError)}
              lowContrast
              hideCloseButton
            />
          )}

          <div className={styles.groups}>
            {tagList.length > 0 && (
              <div className={styles.group}>
                <h3 className={styles.subheading}>Tags</h3>
                <div className={styles.tagRow}>
                  {tagList.map((tag) => (
                    <TagPill key={tag.name} name={tag.name} />
                  ))}
                </div>
                <Link to="/explore" className={styles.more}>
                  All trending tags
                </Link>
              </div>
            )}

            {statusList.length > 0 && (
              <div className={styles.group}>
                <h3 className={styles.subheading}>Posts</h3>
                <div className={styles.posts}>
                  {statusList.map((post) => (
                    <TopicRow key={post.id} post={post} headingLevel={4} />
                  ))}
                </div>
              </div>
            )}

            {linkList.length > 0 && (
              <div className={styles.group}>
                <h3 className={styles.subheading}>Links</h3>
                <div className={styles.links}>
                  {linkList.map((link) => (
                    <LinkCard key={link.url} card={link} />
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
