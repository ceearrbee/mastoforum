import type { ReactNode } from 'react';
import styles from './PageHeading.module.css';

interface Props {
  children: ReactNode;
  /** Page-specific styling for the heading. */
  className?: string;
}

/**
 * The single page-level `<h1>`; each routed view renders one. It is a plain
 * `<h1>` because Carbon's `Heading` demotes to `h2` inside a `Section`.
 * Typography comes from Carbon's productive-heading-04 tokens.
 */
export default function PageHeading({ children, className }: Props) {
  const classes = className ? `${styles.heading} ${className}` : styles.heading;
  return <h1 className={classes}>{children}</h1>;
}
