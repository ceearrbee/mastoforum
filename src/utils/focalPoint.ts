export interface FocalPoint {
  /** -1 (left) to 1 (right). */
  x: number;
  /** -1 (bottom) to 1 (top), as Mastodon defines it. */
  y: number;
}

const clamp = (n: number) => Math.min(1, Math.max(-1, n));
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Map a click inside an image's box to Mastodon's focal-point space. */
export function focalPointFromClick(
  rect: { left: number; top: number; width: number; height: number },
  clientX: number,
  clientY: number,
): FocalPoint {
  if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
  const px = (clientX - rect.left) / rect.width;
  const py = (clientY - rect.top) / rect.height;
  return { x: round2(clamp(px * 2 - 1)), y: round2(clamp(1 - py * 2)) };
}

/** Nudge a focal point by `dx`/`dy` steps (right/up positive), clamped to the image. */
export function nudgeFocalPoint(
  current: FocalPoint | undefined,
  dx: number,
  dy: number,
  step = 0.1,
): FocalPoint {
  const from = current ?? { x: 0, y: 0 };
  return { x: round2(clamp(from.x + dx * step)), y: round2(clamp(from.y + dy * step)) };
}

/** The `focus` media-update parameter: "x,y". */
export function formatFocus(point: FocalPoint): string {
  return `${point.x.toFixed(2)},${point.y.toFixed(2)}`;
}

/** CSS offsets (percent from the top-left) for drawing the marker. */
export function focalPointToPercent(point: FocalPoint): { left: number; top: number } {
  return { left: ((point.x + 1) / 2) * 100, top: ((1 - point.y) / 2) * 100 };
}
