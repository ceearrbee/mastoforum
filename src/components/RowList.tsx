import type { ReactNode } from 'react';
import { ContainedList } from '@carbon/react';
import styles from './RowList.module.css';

interface Props<T> {
  items: readonly T[];
  /** Returns one ContainedListItem; set its `key` here. */
  renderItem: (item: T) => ReactNode;
}

/** Carbon contained list for rows with action buttons; renders nothing when empty. */
export default function RowList<T>({ items, renderItem }: Props<T>) {
  if (items.length === 0) return null;
  return (
    <ContainedList kind="on-page" className={styles.list}>
      {items.map(renderItem)}
    </ContainedList>
  );
}
