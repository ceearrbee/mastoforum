import type { ReactNode } from 'react';
import { useWideLayout } from '../hooks/useWideLayout';
import styles from './AsideLayout.module.css';

interface Props {
  /** Right-column content; only rendered when the viewport is wide. */
  aside: ReactNode;
  /** Accessible name for the aside landmark. */
  label: string;
  children: ReactNode;
}

/**
 * Adds a sticky right column on wide viewports. Below the breakpoint the two
 * wrappers use `display: contents`, so the page lays out as if they were absent.
 * The wrappers stay in place at every width, so crossing the breakpoint (resize,
 * zoom) keeps the page mounted and its composer state intact.
 * `data-aside-layout` lets AppShell widen its content column for this grid.
 */
export default function AsideLayout({ aside, label, children }: Props) {
  const wide = useWideLayout();
  return (
    <div className={wide ? styles.layout : styles.flat} data-aside-layout={wide ? '' : undefined}>
      <div className={wide ? styles.primary : styles.flat}>{children}</div>
      {wide && (
        <aside className={styles.aside} aria-label={label}>
          {aside}
        </aside>
      )}
    </div>
  );
}
