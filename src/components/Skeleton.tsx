import { SkeletonPlaceholder, SkeletonText } from '@carbon/react';
import styles from './Skeleton.module.css';

interface Props {
  rows?: number;
}

/**
 * Loading placeholder for list pages: one row per expected item (avatar, two
 * body lines, one meta line). Carbon's skeleton CSS supplies theme colors and
 * the reduced-motion handling.
 */
export default function SkeletonList({ rows = 5 }: Props) {
  return (
    <>
      <span className="cds--visually-hidden" role="status">
        Loading
      </span>
      <div className={styles.list} aria-hidden="true">
        {Array.from({ length: rows }).map((_, i) => (
          <div className={styles.row} key={i}>
            <SkeletonPlaceholder className={styles.avatar} />
            <div className={styles.lineGroup}>
              <SkeletonText width="65%" />
              <SkeletonText width="40%" />
            </div>
            <SkeletonText width="3.75rem" />
          </div>
        ))}
      </div>
    </>
  );
}
