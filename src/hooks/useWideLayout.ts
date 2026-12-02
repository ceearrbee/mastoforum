import { ASIDE_BREAKPOINT } from '../config';
import { useMediaQuery } from '../utils/useMediaQuery';

/** True when the viewport is wide enough for a page to show its right column. */
export function useWideLayout(): boolean {
  return useMediaQuery(`(min-width: ${ASIDE_BREAKPOINT}px)`);
}
