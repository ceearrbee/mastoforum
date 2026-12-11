import { useEffect, useRef } from 'react';

/**
 * Carbon's SidePanel (1.122.1) handles Escape on window with no topmost guard,
 * so every open panel would close on one keystroke. This stack lets only the
 * newest panel close; visible modals are checked separately.
 */

const stack: symbol[] = [];

export function pushSidePanel(): symbol {
  const token = Symbol('side-panel');
  stack.push(token);
  return token;
}

export function popSidePanel(token: symbol): void {
  const i = stack.indexOf(token);
  if (i !== -1) stack.splice(i, 1);
}

export function isTopSidePanel(token: symbol): boolean {
  return stack.length > 0 && stack[stack.length - 1] === token;
}

/**
 * Registers the open panel on the stack and returns its `onRequestClose`
 * handler, which closes only while the panel is on top and no Carbon modal is
 * visible.
 */
export function useSidePanelClose(open: boolean, onClose: () => void): () => void {
  const tokenRef = useRef<symbol | null>(null);
  useEffect(() => {
    if (!open) return;
    const token = pushSidePanel();
    tokenRef.current = token;
    return () => {
      popSidePanel(token);
      tokenRef.current = null;
    };
  }, [open]);
  return () => {
    if (tokenRef.current && !isTopSidePanel(tokenRef.current)) return;
    if (document.querySelector('.cds--modal.is-visible')) return;
    onClose();
  };
}
