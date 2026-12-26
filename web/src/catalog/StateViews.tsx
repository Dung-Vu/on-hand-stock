import styles from './StateViews.module.css';

// Bề ngang tên hàng giả, tính theo phần trăm cột Sản phẩm; dài ngắn xen nhau như danh sách thật.
const WAITING_GROUPS: ReadonlyArray<readonly number[]> = [
  [62, 71, 48, 66, 55, 74, 59],
  [68, 52, 77, 61, 46, 70, 57],
];

export function CatalogLoading() {
  return (
    <div className={styles.loading} role="status">
      <div className={styles.columns} aria-hidden="true">
        <span className={styles.name}>Sản phẩm</span>
        <span className={styles.available}>Khả dụng</span>
      </div>
      {WAITING_GROUPS.map((rows, group) => (
        <div key={group}>
          <div className={styles.groupBar}>{group === 0 ? 'Đang lấy số tồn kho…' : null}</div>
          <div aria-hidden="true">
            {rows.map((width, row) => (
              <div key={row} className={styles.row}>
                <span className={styles.name}>
                  <i style={{ width: `${width}%` }} />
                </span>
                <span className={styles.available}>
                  <i />
                </span>
                <span className={styles.unit}>
                  <i />
                </span>
                <span className={styles.warehouse}>
                  <i />
                </span>
                <span className={styles.onHand}>
                  <i />
                </span>
              </div>
            ))}
          </div>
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
      <button type="button" className={styles.retry} onClick={onRetry}>
        Thử lại
      </button>
    </div>
  );
}
