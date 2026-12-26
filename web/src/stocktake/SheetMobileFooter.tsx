import type { User } from '@shared/stocktake';
import type { SheetCounts } from './sheet-select';
import styles from './SheetPage.module.css';

export interface SheetMobileFooterProps {
  locked: boolean;
  user: User;
  counts: SheetCounts;
  pendingCount: number;
  busyAction: boolean;
  exporting: boolean;
  hasLines: boolean;
  onRequestLock: () => void;
  onUnlock: () => void;
  onRequestDelete: () => void;
  onExport: () => void;
  onPrint: () => void;
}

export function SheetMobileFooter({
  locked,
  user,
  counts,
  pendingCount,
  busyAction,
  exporting,
  hasLines,
  onRequestLock,
  onUnlock,
  onRequestDelete,
  onExport,
  onPrint,
}: SheetMobileFooterProps) {
  return (
    <div className={styles.doneMobile} data-print="hide">
      {!locked ? (
        <>
          <p>
            {counts.uncounted > 0
              ? `Còn ${counts.uncounted} món chưa đếm.`
              : `Đã đếm đủ ${counts.total} món.`}
          </p>
          <button
            type="button"
            className={`${styles.btn} ${styles.primaryBtn} ${styles.donePrimary}`}
            disabled={pendingCount > 0 || busyAction}
            onClick={onRequestLock}
          >
            Chốt phiếu
          </button>
        </>
      ) : null}

      <div className={styles.doneSecondary}>
        <button
          type="button"
          className={styles.linkBtn}
          disabled={exporting || !hasLines}
          onClick={onExport}
        >
          {exporting ? 'Đang xuất…' : 'Xuất Excel'}
        </button>
        <button type="button" className={styles.linkBtn} onClick={onPrint}>
          In
        </button>
        {locked && user.role === 'admin' ? (
          <>
            <button
              type="button"
              className={styles.linkBtn}
              disabled={busyAction}
              onClick={onUnlock}
            >
              Mở lại phiếu
            </button>
            <button
              type="button"
              className={`${styles.linkBtn} ${styles.linkDanger}`}
              disabled={busyAction}
              onClick={onRequestDelete}
            >
              Xoá phiếu
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
