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

export function EmptyState({
  warehouse,
  q,
  otherWarehouseMatches,
  isTet,
  onSearchAllWarehouses,
  onClearFilters,
}: EmptyStateProps) {
  const trimmedQ = q.trim();
  const hasOtherMatches = Boolean(warehouse && trimmedQ && otherWarehouseMatches > 0);
  const warehouseTitle = warehouse
    ? /^kho\s/i.test(warehouse)
      ? warehouse
      : `Kho ${warehouse}`
    : '';

  let title = 'Không có sản phẩm phù hợp';
  let description = 'Thử bỏ bớt bộ lọc đang chọn.';
  let actionLabel = 'Xem tất cả';
  let onAction = onClearFilters;

  if (hasOtherMatches) {
    title = `${warehouseTitle} không có “${trimmedQ}”`;
    description = `Có ${otherWarehouseMatches} món khớp ở kho khác.`;
    actionLabel = 'Tìm ở tất cả kho';
    onAction = onSearchAllWarehouses;
  } else if (trimmedQ) {
    title = warehouseTitle
      ? `${warehouseTitle} không có “${trimmedQ}”`
      : `Không tìm thấy “${trimmedQ}”`;
    description = 'Thử từ khoá ngắn hơn hoặc kiểm tra lại bộ lọc.';
    actionLabel = 'Xoá bộ lọc';
    onAction = onClearFilters;
  }

  return (
    <div className={styles.empty}>
      {isTet ? <BanhChung /> : null}
      <h3>{title}</h3>
      <p>{description}</p>
      <button type="button" className={styles.button} onClick={onAction}>
        {actionLabel}
      </button>
    </div>
  );
}
