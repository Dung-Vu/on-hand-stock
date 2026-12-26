import type { CSSProperties } from 'react';
import styles from './FirecrackerProgress.module.css';

export interface FirecrackerProgressProps {
  counted: number;
  total: number;
  isTet: boolean;
}

export function FirecrackerProgress({ counted, total, isTet }: FirecrackerProgressProps) {
  const pct = total > 0 ? Math.min(100, Math.max(0, (counted / total) * 100)) : 0;
  const isFull = total > 0 && counted >= total;

  if (!isTet) {
    return (
      <div
        className={styles.flat}
        role="progressbar"
        aria-label="Tiến độ kiểm kho"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={counted}
      >
        <i className={styles.flatFill} style={{ width: `${pct}%` }} />
      </div>
    );
  }

  return (
    <div
      className={styles.phao}
      role="progressbar"
      aria-label="Tiến độ kiểm kho"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={counted}
      style={{ '--p': `${pct}%` } as CSSProperties}
    >
      <i className={styles.phaoTrack} aria-hidden="true" />
      <i
        className={isFull ? `${styles.phaoFill} ${styles.phaoFull}` : styles.phaoFill}
        aria-hidden="true"
      />
    </div>
  );
}
