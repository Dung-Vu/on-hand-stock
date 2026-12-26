import type { CompanyKey } from '@shared/catalog';
import type { Sheet, User } from '@shared/stocktake';
import { formatDateVN, formatVietnamTime } from '../theme/tet/season';
import { FirecrackerProgress } from './FirecrackerProgress';
import { LockSeal } from './LockSeal';
import type { DroppedItemNotice } from './save-queue';
import { SheetExtras, SheetFilterTools } from './SheetFilterTools';
import {
  formatMonthVN,
  formatWarehouseHeading,
  type LineFilter,
  type SheetCounts,
} from './sheet-select';
import styles from './SheetPage.module.css';

export interface SheetHeaderProps {
  sheet: Sheet;
  user: User;
  counts: SheetCounts;
  isTet: boolean;
  q: string;
  filter: LineFilter;
  companyFilter: CompanyKey | '';
  pendingCount: number;
  online: boolean;
  busyAction: boolean;
  exporting: boolean;
  noticeError: string;
  droppedNotices: readonly DroppedItemNotice[];
  onBack: () => void;
  onSearchChange: (q: string) => void;
  onFilterChange: (filter: LineFilter) => void;
  onCompanyFilterChange: (company: CompanyKey | '') => void;
  onRetryPending: () => void;
  onDismissDropped: () => void;
  onRequestLock: () => void;
  onUnlock: () => void;
  onRequestDelete: () => void;
  onExport: () => void;
  onPrint: () => void;
}

export function SheetHeader(props: SheetHeaderProps) {
  const { sheet, user, counts, pendingCount, online, isTet } = props;
  const locked = sheet.status === 'locked';
  const titleText = `${formatWarehouseHeading(sheet.warehouse)}, tháng ${formatMonthVN(sheet.month)}`;
  const subtitleText =
    locked && sheet.lockedAt
      ? `Chốt lúc ${formatVietnamTime(sheet.lockedAt)} ngày ${formatDateVN(sheet.lockedAt)}, người chốt: ${sheet.lockedBy || 'quản trị'}`
      : `Người lập: ${sheet.createdBy}`;

  return (
    <>
      <div className={styles.headIntro} data-print="hide">
        <div className="wrap">
          <button type="button" className={styles.backLink} onClick={props.onBack}>
            ← Danh sách phiếu
          </button>

          <div className={styles.h1}>
            <div>
              <h2 className={styles.title}>{titleText}</h2>
              <p className={styles.subtitle}>{subtitleText}</p>
            </div>

            {locked ? <LockSeal className={styles.seal} /> : null}

            <div className={`${styles.acts} ${styles.onlyDesktop}`}>
              <button
                type="button"
                className={styles.linkBtn}
                disabled={props.exporting || sheet.lines.length === 0}
                onClick={props.onExport}
              >
                {props.exporting ? 'Đang xuất…' : 'Xuất Excel'}
              </button>
              <button type="button" className={styles.linkBtn} onClick={props.onPrint}>
                In
              </button>
              {!locked ? (
                <button
                  type="button"
                  className={`${styles.btn} ${styles.primaryBtn}`}
                  disabled={pendingCount > 0 || props.busyAction}
                  title={pendingCount > 0 ? 'Gửi hết số chưa lưu trước khi chốt phiếu' : undefined}
                  onClick={props.onRequestLock}
                >
                  Chốt phiếu
                </button>
              ) : user.role === 'admin' ? (
                <>
                  <button
                    type="button"
                    className={styles.btn}
                    disabled={props.busyAction}
                    onClick={props.onUnlock}
                  >
                    Mở lại phiếu
                  </button>
                  <button
                    type="button"
                    className={`${styles.linkBtn} ${styles.linkDanger}`}
                    disabled={props.busyAction}
                    onClick={props.onRequestDelete}
                  >
                    Xoá phiếu
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* Chỉ giữ dính phần gọn (dây pháo, tiến độ, tìm & lọc) để mở bàn phím điện thoại không che hết. */}
      <div className={styles.stickyBar} data-print="hide" data-testid="sheet-sticky">
        <div className="wrap">
          <FirecrackerProgress counted={counts.counted} total={counts.total} isTet={isTet} />

          <div className={styles.prog}>
            <span>
              Đã đếm <b>{counts.counted}/{counts.total}</b>
            </span>
            <span className={styles.le}>
              Lệch <b>{counts.different}</b>
            </span>
            {pendingCount > 0 ? (
              <span className={styles.un}>
                {pendingCount} món chưa lưu
                <button type="button" className={styles.retryInline} onClick={props.onRetryPending}>
                  Gửi lại
                </button>
              </span>
            ) : !online ? (
              <span className={styles.un}>Mất mạng</span>
            ) : null}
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

      <SheetExtras
        hasBothCompanies={counts.hasBothCompanies}
        companyFilter={props.companyFilter}
        online={online}
        droppedNotices={props.droppedNotices}
        noticeError={props.noticeError}
        onCompanyFilterChange={props.onCompanyFilterChange}
        onDismissDropped={props.onDismissDropped}
      />
    </>
  );
}
