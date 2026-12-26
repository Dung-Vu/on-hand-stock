import type { Sheet } from '@shared/stocktake';
import { formatDateVN, formatVietnamTime } from '../theme/tet/season';
import { formatMonthVN, formatWarehouseHeading, type SheetCounts } from './sheet-select';
import styles from './SheetPage.module.css';

export function SheetLoadState({
  loading,
  error,
  onRetry,
  onBack,
}: {
  loading: boolean;
  error: string;
  onRetry: () => void;
  onBack: () => void;
}) {
  return (
    <main id="main-content" className={`wrap ${styles.kk}`} tabIndex={-1}>
      <div className={styles.sheet}>
        <div className={styles.stateBox} role={loading ? undefined : 'alert'}>
          <h2>{loading ? 'Đang tải phiếu kiểm kho…' : 'Không tải được phiếu kiểm kho'}</h2>
          <p>
            {loading
              ? 'Chờ trong giây lát.'
              : error || 'Phiếu không tồn tại hoặc máy chủ đang gặp sự cố.'}
          </p>
          {!loading ? (
            <div className={styles.doneSecondary}>
              <button type="button" className={`${styles.btn} ${styles.primaryBtn}`} onClick={onRetry}>
                Thử lại
              </button>
              <button type="button" className={styles.btn} onClick={onBack}>
                Về danh sách phiếu
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </main>
  );
}

export function SheetPrintHeader({ sheet, counts }: { sheet: Sheet; counts: SheetCounts }) {
  const locked = sheet.status === 'locked';
  return (
    <div className="print-only">
      <h2>
        Phiếu kiểm kho — {formatWarehouseHeading(sheet.warehouse)}, tháng {formatMonthVN(sheet.month)}
      </h2>
      <p>
        Đã đếm {counts.counted}/{counts.total}, lệch {counts.different}
        {locked && sheet.lockedAt
          ? ` · ĐÃ CHỐT bởi ${sheet.lockedBy ?? ''} lúc ${formatDateVN(sheet.lockedAt)} ${formatVietnamTime(sheet.lockedAt)}`
          : ''}
      </p>
    </div>
  );
}

export function SheetPrintSignatures() {
  return (
    <div className="print-only print-signatures">
      <div>
        <strong>Người đếm</strong>
        <span>(Ký, ghi rõ họ tên)</span>
        <i />
      </div>
      <div>
        <strong>Thủ kho</strong>
        <span>(Ký, ghi rõ họ tên)</span>
        <i />
      </div>
      <div>
        <strong>Kế toán</strong>
        <span>(Ký, ghi rõ họ tên)</span>
        <i />
      </div>
    </div>
  );
}
