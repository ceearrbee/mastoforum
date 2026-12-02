import { Button } from '@carbon/react';
import {
  focalPointFromClick,
  focalPointToPercent,
  nudgeFocalPoint,
  type FocalPoint,
} from '../utils/focalPoint';
import styles from './FocalPointPicker.module.css';

interface Props {
  src: string;
  /** File name, for the accessible label. */
  name: string;
  value: FocalPoint | undefined;
  onChange: (value: FocalPoint | undefined) => void;
}

// Arrow key -> (dx, dy); y grows upward, matching Mastodon's focus space.
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

/** Image preview where a click (or the arrow keys) sets the point Mastodon keeps in frame when cropping. */
export default function FocalPointPicker({ src, name, value, onChange }: Props) {
  const marker = value ? focalPointToPercent(value) : null;

  return (
    <div className={styles.wrap}>
      <button
        type="button"
        className={styles.frame}
        aria-label={`Set focal point for ${name}. Click the image, or use the arrow keys.`}
        onClick={(e) => {
          // Keyboard activation reports detail 0 and no real pointer position.
          if (e.detail === 0) return;
          onChange(focalPointFromClick(e.currentTarget.getBoundingClientRect(), e.clientX, e.clientY));
        }}
        onKeyDown={(e) => {
          const step = ARROWS[e.key];
          if (!step) return;
          e.preventDefault();
          onChange(nudgeFocalPoint(value, step[0], step[1]));
        }}
      >
        <img src={src} alt="" className={styles.img} />
        {marker && (
          <span
            className={styles.marker}
            data-testid="focal-marker"
            style={{ left: `${marker.left}%`, top: `${marker.top}%` }}
          />
        )}
      </button>
      <div className={styles.status} aria-live="polite">
        {value ? (
          <>
            <span>
              Focal point set ({value.x}, {value.y})
            </span>
            <Button kind="ghost" size="sm" onClick={() => onChange(undefined)}>
              Clear focal point
            </Button>
          </>
        ) : (
          <span>Click the image to choose what stays in frame when cropped.</span>
        )}
      </div>
    </div>
  );
}
