import { BanhChung } from '../theme/banh-chung';
import styles from './EmptyState.module.css';

export interface EmptyStateProps {
  warehouse: string;
  q: string;
  otherWarehouseMatches: number;
  isTet: boolean;
  onSearchAllWarehouses: () => void;
  onClearFilters: () => void;
}

function warehouseTitle(warehouse: string): string {
  return /^kho\s/i.test(warehouse) ? warehouse : `Kho ${warehouse}`;
}

export function EmptyState({
  warehouse,
  q,
  otherWarehouseMatches,
  isTet,
  onSearchAllWarehouses,
  onClearFilters,
}: EmptyStateProps) {
  const query = q.trim();
  const inOtherWarehouses = Boolean(warehouse && query && otherWarehouseMatches > 0);

  let sentence = 'Không có món nào hợp với bộ lọc đang chọn.';
  if (inOtherWarehouses) {
    sentence = `${warehouseTitle(warehouse)} không có “${query}”, nhưng kho khác có.`;
  } else if (query) {
    sentence = `Không thấy món nào khớp “${query}”.`;
  }

  return (
    <div className={styles.empty} role="status">
      {isTet ? <BanhChung /> : null}
      <p className={styles.sentence}>{sentence}</p>
      <button
        type="button"
        className={styles.button}
        onClick={inOtherWarehouses ? onSearchAllWarehouses : onClearFilters}
      >
        {inOtherWarehouses ? 'Tìm ở mọi kho' : 'Xem tất cả'}
      </button>
    </div>
  );
}
