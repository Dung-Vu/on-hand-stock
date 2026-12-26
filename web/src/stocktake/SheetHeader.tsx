import type { CompanyKey } from '@shared/catalog';
import type { Sheet } from '@shared/stocktake';
import { formatDateVN, formatVietnamTime } from '../theme/tet/season';
import ui from '../ui/ui.module.css';
import { CountProgress } from './CountProgress';
import { SaveStatus } from './SaveStatus';
import { SheetActions, type SheetActionsProps } from './SheetActions';
import type { DroppedItemNotice } from './save-queue';
import { SheetFilterTools } from './SheetFilterTools';
import { SheetNotices } from './SheetNotices';
import {
  formatMonthVN,
  formatWarehouseHeading,
  type LineFilter,
  type SheetCounts,
} from './sheet-select';
import styles from './SheetPage.module.css';

export interface SheetHeaderProps {
  sheet: Sheet;
  counts: SheetCounts;
  q: string;
  filter: LineFilter;
  companyFilter: CompanyKey | '';
  pendingCount: number;
  online: boolean;
  noticeError: string;
  droppedNotices: readonly DroppedItemNotice[];
  actions: SheetActionsProps;
  onBack: () => void;
  onSearchChange: (q: string) => void;
  onFilterChange: (filter: LineFilter) => void;
  onCompanyFilterChange: (company: CompanyKey | '') => void;
  onRetryPending: () => void;
  onDismissDropped: () => void;
}

export function SheetHeader(props: SheetHeaderProps) {
  const { sheet, counts, pendingCount } = props;
  const locked = sheet.status === 'locked';

  return (
    <>
      <div className={`wrap ${styles.head}`} data-print="hide">
        <button type="button" className={styles.back} onClick={props.onBack}>
          <svg viewBox="0 0 8 12" aria-hidden="true">
            <path d="M6.5 1 1.5 6l5 5" />
          </svg>
          Danh sách phiếu
        </button>

        <div className={styles.title}>
          <h2 className={ui.heading}>
            {formatWarehouseHeading(sheet.warehouse)}, tháng {formatMonthVN(sheet.month)}
          </h2>
          {locked ? <span className={`${ui.badge} ${ui.good}`}>Đã chốt</span> : null}
        </div>

        <p className={styles.subtitle}>
          {locked && sheet.lockedAt
            ? `${sheet.lockedBy || 'Quản trị'} chốt lúc ${formatVietnamTime(sheet.lockedAt)}, ${formatDateVN(sheet.lockedAt)}`
            : `${sheet.createdBy} lập phiếu`}
        </p>

        <div className={styles.headActions}>
          <SheetActions {...props.actions} />
        </div>
      </div>

      <SheetNotices
        droppedNotices={props.droppedNotices}
        noticeError={props.noticeError}
        onDismissDropped={props.onDismissDropped}
      />

      {/* Chỉ giữ dính phần gọn (tiến độ, tìm, lọc) để bàn phím điện thoại không che hết bảng. */}
      <div className={styles.bar} data-print="hide" data-testid="sheet-sticky">
        <div className="wrap">
          <div className={styles.progress}>
            <span>
              Đã đếm{' '}
              <b>
                {counts.counted}/{counts.total}
              </b>
            </span>
            <CountProgress counted={counts.counted} total={counts.total} />
            {locked ? null : (
              <SaveStatus
                pendingCount={pendingCount}
                online={props.online}
                onRetry={props.onRetryPending}
              />
            )}
          </div>

          <SheetFilterTools
            counts={counts}
            q={props.q}
            filter={props.filter}
            companyFilter={props.companyFilter}
            onSearchChange={props.onSearchChange}
            onFilterChange={props.onFilterChange}
            onCompanyFilterChange={props.onCompanyFilterChange}
          />
        </div>
      </div>
    </>
  );
}
