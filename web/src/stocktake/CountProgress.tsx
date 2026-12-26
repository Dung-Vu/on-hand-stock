import styles from './CountProgress.module.css';

export interface CountProgressProps {
  counted: number;
  total: number;
}

export function CountProgress({ counted, total }: CountProgressProps) {
  const pct = total > 0 ? Math.min(100, Math.max(0, (counted / total) * 100)) : 0;
  return (
    <div
      className={styles.track}
      role="progressbar"
      aria-label="Tiến độ kiểm kho"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={counted}
    >
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}
