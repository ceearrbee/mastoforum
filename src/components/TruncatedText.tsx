import type { ReactNode } from 'react';
import styles from './TruncatedText.module.css';

interface Props {
  children: ReactNode;
  className?: string;
  /** Native hover tooltip with the full text; the content itself stays in the a11y tree. */
  title: string;
}

/**
 * Single-line visual ellipsis. Truncation is CSS-only, so the full text always
 * stays in the a11y tree. Never slice children in JS to shorten them.
 */
export default function TruncatedText({ children, className, title }: Props) {
  const classes = [styles.truncated, className].filter(Boolean).join(' ');
  return (
    <span className={classes} title={title}>
      {children}
    </span>
  );
}
