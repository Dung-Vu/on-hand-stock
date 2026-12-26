import type { SheetSummary } from '@shared/stocktake';
import ui from '../ui/ui.module.css';
import { formatMonthVN } from './sheet-select';
import styles from './SheetListPage.module.css';

export interface SheetListTableProps {
  sheets: readonly SheetSummary[];
  onOpenSheet: (sheetId: number) => void;
}

function statusMeta(item: SheetSummary): { label: string; tone: string | undefined } {
  if (item.status === 'locked') return { label: 'Đã chốt', tone: ui.good };
  if (item.total > 0 && item.counted >= item.total) return { label: 'Đếm đủ', tone: ui.info };
  return { label: 'Đang đếm', tone: ui.warn };
}

export function SheetListTable({ sheets, onOpenSheet }: SheetListTableProps) {
  const wideNumber = `${ui.num} ${styles.desktopOnly}`;

  return (
    <table className={ui.table}>
      <caption className="sr-only">Danh sách phiếu kiểm kho</caption>
      <thead>
        <tr>
          <th scope="col">Kho</th>
          <th scope="col">Tháng</th>
          <th scope="col" className={ui.num}>
            Đã đếm
          </th>
          <th scope="col" className={wideNumber}>
            Tổng món
          </th>
          <th scope="col" className={ui.num}>
            Lệch
          </th>
          <th scope="col" className={styles.desktopOnly}>
            Người lập
          </th>
          <th scope="col">Tình trạng</th>
        </tr>
      </thead>
      <tbody>
        {sheets.map((item) => {
          const { label, tone } = statusMeta(item);
          return (
            <tr key={item.id} className={styles.row} onClick={() => onOpenSheet(item.id)}>
              <td>
                {/* Bấm nút thì sự kiện nổi lên dòng, dòng lo việc mở phiếu. */}
                <button type="button">{item.warehouse}</button>
              </td>
              <td>{formatMonthVN(item.month)}</td>
              <td className={wideNumber}>{item.counted}</td>
              <td className={wideNumber}>{item.total}</td>
              <td className={`${ui.num} ${styles.onlyMobile}`}>
                {item.counted}/{item.total}
              </td>
              <td className={`${ui.num} ${item.different > 0 ? styles.diff : styles.muted}`}>
                {item.different}
              </td>
              <td className={`${styles.muted} ${styles.desktopOnly}`}>{item.createdBy}</td>
              <td>
                <span className={`${ui.badge} ${tone}`}>{label}</span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
