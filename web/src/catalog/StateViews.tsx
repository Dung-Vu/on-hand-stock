import styles from './StateViews.module.css';

// Bề ngang tên hàng giả, phần trăm cột Sản phẩm; dài ngắn xen nhau như danh sách thật.
const WAITING_ROWS = [52, 61, 38, 56, 45, 64, 49, 58, 42, 67, 51, 36, 60, 47];

export function CatalogLoading() {
  return (
    <div className={styles.loading} role="status">
      <span className="sr-only">Đang lấy số tồn kho…</span>
      {WAITING_ROWS.map((width, row) => (
        <div key={row} className={styles.row} aria-hidden="true">
          <i style={{ width: `${width}%` }} />
          <i />
          <i />
          <i />
        </div>
      ))}
    </div>
  );
}

export interface CatalogErrorProps {
  message: string;
  onRetry: () => void;
}

export function CatalogError({ message, onRetry }: CatalogErrorProps) {
  return (
    <div className={styles.error} role="alert">
      <p>{message}</p>
      <button type="button" onClick={onRetry}>
        Thử lại
      </button>
    </div>
  );
}
