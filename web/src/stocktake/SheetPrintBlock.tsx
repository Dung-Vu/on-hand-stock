import type { Sheet } from '@shared/stocktake';
import { formatDateVN, formatVietnamTime } from '../theme/tet/season';
import ui from '../ui/ui.module.css';
import { formatMonthVN, formatWarehouseHeading, type SheetCounts } from './sheet-select';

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
    <main id="main-content" className={`wrap ${ui.page}`} tabIndex={-1}>
      <div className={`${ui.card} ${ui.state}`} role={loading ? 'status' : 'alert'}>
        <p>{loading ? 'Đang tải phiếu kiểm kho…' : error || 'Không tải được phiếu kiểm kho.'}</p>
        {loading ? null : (
          <div className={ui.stateActions}>
            <button type="button" className={ui.btn} onClick={onBack}>
              Danh sách phiếu
            </button>
            <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={onRetry}>
              Thử lại
            </button>
          </div>
        )}
      </div>
    </main>
  );
}

export function SheetPrintHeader({
  sheet,
  counts,
  printed,
}: {
  sheet: Sheet;
  counts: SheetCounts;
  printed: number;
}) {
  const locked = sheet.status === 'locked';
  return (
    <div className="print-only">
      <h2>
        Phiếu kiểm {formatWarehouseHeading(sheet.warehouse)}, tháng {formatMonthVN(sheet.month)}
      </h2>
      <p>
        Đã đếm {counts.counted}/{counts.total} món, lệch {counts.different} món.
        {locked && sheet.lockedAt
          ? ` ${sheet.lockedBy ?? ''} chốt lúc ${formatVietnamTime(sheet.lockedAt)}, ${formatDateVN(sheet.lockedAt)}.`
          : ' Phiếu chưa chốt.'}
      </p>
      {printed < counts.total ? (
        <p>
          Bản in theo bộ lọc, chỉ có {printed}/{counts.total} món.
        </p>
      ) : null}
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
