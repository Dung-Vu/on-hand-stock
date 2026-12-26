import type { StockStatus } from '@shared/catalog';
import { STATUS_LABELS } from './select';
import styles from './StatusBadge.module.css';

/** Chỉ hiện khi bất thường: hàng còn bình thường thì không ghi gì. */
export function StatusBadge({ status }: { status: StockStatus }) {
  if (status === 'in') return null;
  return <span className={`${styles.badge} ${styles[status]}`}>{STATUS_LABELS[status]}</span>;
}
