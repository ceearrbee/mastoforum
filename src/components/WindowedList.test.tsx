import { createRef } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WindowedList, { type WindowedListHandle } from './WindowedList';
import { fakeVirtualizer } from '../test/fakeVirtualizer';

vi.mock('@tanstack/react-virtual', () => import('../test/fakeVirtualizer'));

const getItemKey = (i: number) => `k${i}`;
const estimateSize = () => 100;

function renderList(count: number, virtualize: boolean, handle = createRef<WindowedListHandle>()) {
  const view = render(
    <WindowedList
      ref={handle}
      className="list"
      count={count}
      virtualize={virtualize}
      getItemKey={getItemKey}
      estimateSize={estimateSize}
      renderItem={(i) => <button type="button">item {i}</button>}
    />,
  );
  return { ...view, handle };
}

const labels = () => screen.getAllByRole('button').map((b) => b.textContent);

describe('WindowedList', () => {
  beforeEach(() => fakeVirtualizer.reset());
  afterEach(cleanup);

  it('renders every item as plain DOM, with no wrappers, when not virtualized', () => {
    const { container, handle } = renderList(12, false);
    expect(screen.getAllByRole('button')).toHaveLength(12);
    expect(container.querySelector('[data-virtual-item]')).toBeNull();
    expect(container.querySelector('.list')?.children).toHaveLength(12);
    expect(handle.current?.virtualized).toBe(false);
    expect(() => handle.current?.scrollToIndex(3)).not.toThrow();
  });

  it('mounts only the windowed items and reserves the full height when virtualized', () => {
    const { container, handle } = renderList(50, true);
    expect(labels()).toEqual(['item 0', 'item 1', 'item 2', 'item 3', 'item 4']);
    expect(handle.current?.virtualized).toBe(true);
    const sizer = container.querySelector('.list > div') as HTMLElement;
    expect(sizer.style.height).toBe('5000px');
    const wrappers = container.querySelectorAll('[data-virtual-item]');
    expect([...wrappers].map((w) => w.getAttribute('data-index'))).toEqual(['0', '1', '2', '3', '4']);
    expect(container.querySelector('[data-last]')).toBeNull();
  });

  it('positions each wrapper from its start offset', () => {
    const { container } = renderList(50, true);
    const third = container.querySelector('[data-index="2"]') as HTMLElement;
    expect(third.style.top).toBe('200px');
    expect(third.style.position).toBe('absolute');
  });

  it('marks the last item so its divider can be dropped', () => {
    fakeVirtualizer.windowSize = 50;
    const { container } = renderList(50, true);
    const last = container.querySelector('[data-last]');
    expect(last?.getAttribute('data-index')).toBe('49');
    expect(container.querySelectorAll('[data-last]')).toHaveLength(1);
  });

  it('mounts an off-screen item and scrolls to it through the handle', () => {
    const { handle } = renderList(50, true);
    expect(screen.queryByText('item 30')).toBeNull();
    act(() => handle.current?.scrollToIndex(30, { align: 'center' }));
    expect(fakeVirtualizer.scrollToIndex).toHaveBeenCalledWith(30, {
      align: 'center',
      behavior: 'auto',
    });
    expect(screen.getByText('item 30')).toBeInTheDocument();
    expect(screen.queryByText('item 0')).toBeNull();
  });

  it('defaults to auto alignment', () => {
    const { handle } = renderList(50, true);
    act(() => handle.current?.scrollToIndex(10));
    expect(fakeVirtualizer.scrollToIndex).toHaveBeenCalledWith(10, {
      align: 'auto',
      behavior: 'auto',
    });
  });

  it('keeps the focused item mounted after the window moves away', () => {
    const { handle } = renderList(50, true);
    act(() => screen.getByText('item 1').focus());
    act(() => handle.current?.scrollToIndex(30));
    expect(screen.getByText('item 1')).toBeInTheDocument();
    expect(screen.getByText('item 30')).toBeInTheDocument();
    // The pinned item still sits in index order, ahead of the window.
    expect(labels()[0]).toBe('item 1');
  });

  it('drops the pin once focus leaves the list', () => {
    const { handle } = renderList(50, true);
    const outside = document.createElement('input');
    document.body.appendChild(outside);
    act(() => screen.getByText('item 1').focus());
    act(() => outside.focus());
    act(() => handle.current?.scrollToIndex(30));
    expect(screen.queryByText('item 1')).toBeNull();
    outside.remove();
  });
});
