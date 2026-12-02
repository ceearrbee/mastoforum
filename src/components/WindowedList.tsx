import {
  Fragment,
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { defaultRangeExtractor, useWindowVirtualizer, type Range } from '@tanstack/react-virtual';

/** Space kept above a scrolled-to item for the sticky header (56px) plus a margin. */
const SCROLL_PADDING_TOP = 72;

export interface WindowedListHandle {
  /** True while only the items near the viewport are mounted. */
  readonly virtualized: boolean;
  /** Mount item `index` and scroll it into the viewport; a no-op in plain mode. */
  scrollToIndex: (index: number, options?: { align?: 'start' | 'center' | 'end' | 'auto' }) => void;
}

interface Props {
  count: number;
  /** Mount only the items near the viewport; false renders every item as plain DOM. */
  virtualize: boolean;
  /** Stable key per item. Memoize it: a new function identity re-measures the list. */
  getItemKey: (index: number) => string;
  renderItem: (index: number) => ReactNode;
  /** Height in px assumed for an item until it has been measured. */
  estimateSize: (index: number) => number;
  className?: string;
  /** Pixels between items when virtualized (match the plain layout's gap). */
  gap?: number;
  /** Items rendered beyond each edge of the viewport. */
  overscan?: number;
  ref?: Ref<WindowedListHandle>;
}

const PLAIN_HANDLE: WindowedListHandle = {
  virtualized: false,
  scrollToIndex() {
    // Plain DOM: every item is mounted, so callers scroll the element itself.
  },
};

function PlainBody({ count, getItemKey, renderItem, className, ref }: Props) {
  useImperativeHandle(ref, () => PLAIN_HANDLE, []);
  return (
    <div className={className}>
      {Array.from({ length: count }, (_, i) => (
        <Fragment key={getItemKey(i)}>{renderItem(i)}</Fragment>
      ))}
    </div>
  );
}

function VirtualBody({
  count,
  getItemKey,
  renderItem,
  estimateSize,
  className,
  gap = 0,
  overscan = 6,
  ref,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  // Index of the item holding focus; it stays mounted so scrolling away from a
  // focused post doesn't drop focus onto <body>.
  const pinnedRef = useRef<number | null>(null);
  // Distance from the document top to the list, which the window virtualizer
  // needs because the list sits below the page heading and toolbar.
  const [scrollMargin, setScrollMargin] = useState(0);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const parent = container?.parentElement;
    if (!container || !parent) return;
    // Fires on observe and whenever content above the list changes the layout.
    const observer = new ResizeObserver(() => {
      setScrollMargin(Math.round(container.getBoundingClientRect().top + window.scrollY));
    });
    observer.observe(parent);
    return () => observer.disconnect();
  }, []);

  const rangeExtractor = useCallback((range: Range) => {
    const indexes = defaultRangeExtractor(range);
    const pinned = pinnedRef.current;
    if (pinned === null || pinned >= range.count || indexes.includes(pinned)) return indexes;
    return [...indexes, pinned].sort((a, b) => a - b);
  }, []);

  const virtualizer = useWindowVirtualizer({
    count,
    estimateSize,
    getItemKey,
    overscan,
    gap,
    scrollMargin,
    rangeExtractor,
    scrollPaddingStart: SCROLL_PADDING_TOP,
  });

  useImperativeHandle(
    ref,
    () => ({
      virtualized: true,
      // Instant jump: smooth-scrolling thousands of px past unmeasured items overshoots.
      scrollToIndex: (index, options) =>
        virtualizer.scrollToIndex(index, { align: options?.align ?? 'auto', behavior: 'auto' }),
    }),
    [virtualizer],
  );

  const trackFocus = (e: FocusEvent<HTMLDivElement>) => {
    const item = (e.target as HTMLElement).closest('[data-index]');
    pinnedRef.current = item ? Number(item.getAttribute('data-index')) : null;
  };
  const releaseFocus = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) pinnedRef.current = null;
  };

  return (
    <div ref={containerRef} className={className} onFocus={trackFocus} onBlur={releaseFocus}>
      <div style={{ position: 'relative', width: '100%', height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((item) => (
          // `top` rather than a transform keeps each item out of its own stacking
          // context, so a menu opening past the item's edge isn't painted over.
          <div
            key={item.key}
            ref={virtualizer.measureElement}
            data-index={item.index}
            data-virtual-item=""
            data-last={item.index === count - 1 ? '' : undefined}
            style={{
              position: 'absolute',
              top: item.start - scrollMargin,
              left: 0,
              width: '100%',
            }}
          >
            {renderItem(item.index)}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * A list that mounts only the items near the viewport once `virtualize` is set,
 * and renders every item as ordinary DOM otherwise (short lists, and jsdom,
 * which has no layout to measure).
 */
export default function WindowedList(props: Props) {
  return props.virtualize ? <VirtualBody {...props} /> : <PlainBody {...props} />;
}
