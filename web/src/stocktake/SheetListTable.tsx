import type { SheetSummary } from '@shared/stocktake';
import { formatMonthVN } from './sheet-select';
import styles from './SheetListPage.module.css';

export interface SheetListTableProps {
  sheets: readonly SheetSummary[];
  onOpenSheet: (sheetId: number) => void;
}

function statusMeta(item: SheetSummary): { label: string; className: string } {
  if (item.status === 'locked') return { label: 'Đã chốt', className: styles.locked ?? '' };
  if (item.total > 0 && item.counted >= item.total) {
    return { label: 'Đếm đủ', className: styles.ready ?? '' };
  }
  return { label: 'Đang đếm', className: styles.counting ?? '' };
}

export function SheetListTable({ sheets, onOpenSheet }: SheetListTableProps) {
  return (
    <table className={styles.table}>
      <caption className="sr-only">Danh sách phiếu kiểm kho</caption>
      <thead>
        <tr>
          <th scope="col">Kho</th>
          <th scope="col">Tháng</th>
          <th scope="col" className={styles.num}>Đã đếm</th>
          <th scope="col" className={styles.num}>Tổng món</th>
          <th scope="col" className={styles.num}>Lệch</th>
          <th scope="col">Người lập</th>
          <th scope="col">Tình trạng</th>
        </tr>
      </thead>
      <tbody>
        {sheets.map((item) => {
          const st = statusMeta(item);
          return (
            <tr key={item.id} className={styles.row} onClick={() => onOpenSheet(item.id)}>
              <td className={styles.cellWh}>
                <button
                  type="button"
                  className={styles.openBtn}
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpenSheet(item.id);
                  }}
                >
                  {item.warehouse}
                </button>
              </td>
              <td className={styles.desktopOnly}>{formatMonthVN(item.month)}</td>
              <td className={`${styles.num} ${styles.desktopOnly}`}>{item.counted}</td>
              <td className={`${styles.num} ${styles.desktopOnly}`}>{item.total}</td>
              <td
                className={`${styles.num} ${styles.desktopOnly} ${
                  item.different > 0 ? styles.diff : styles.muted
                }`}
              >
                {item.different}
              </td>
              <td className={`${styles.muted} ${styles.desktopOnly}`}>{item.createdBy}</td>
              <td className={styles.cellStatus}>
                <span className={`${styles.status} ${st.className}`}>{st.label}</span>
              </td>
              <td className={`${styles.cellMonthMob} ${styles.onlyMobile}`}>
                Tháng {formatMonthVN(item.month)}
              </td>
              <td className={`${styles.cellStatsMob} ${styles.onlyMobile}`}>
                {item.counted}/{item.total} món, lệch {item.different}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
