import type { CSSProperties } from 'react';
import type { StockItem } from '@shared/catalog';
import { formatDateVN } from '../theme/tet/season';
import {
  STATUS_LABELS,
  formatLotsCell,
  formatNumber,
  heldQty,
  type StockGroup,
  type VisibleColumns,
} from './select';
import styles from './StockTable.module.css';

export interface StockTableProps {
  groups: readonly StockGroup[];
  columns: VisibleColumns;
  warehouseLabel: string;
  onSelectItem: (item: StockItem) => void;
}

export function StockTable({ groups, columns, warehouseLabel, onSelectItem }: StockTableProps) {
  const colCount =
    5 +
    Number(columns.warehouse) +
    Number(columns.lot) +
    Number(columns.held) +
    Number(columns.incoming) * 2 +
    Number(columns.discontinued);

  const handleRowClick = (item: StockItem) => {
    // Không mở hộp chi tiết khi người dùng đang bôi đen để sao chép tên sản phẩm.
    const selectedText = window.getSelection()?.toString();
    if (selectedText && selectedText.trim().length > 0) return;
    onSelectItem(item);
  };

  return (
    <table className={styles.table}>
      <caption className="sr-only">Danh sách tồn kho {warehouseLabel}</caption>
      <thead>
        <tr>
          <th scope="col">Sản phẩm</th>
          {columns.warehouse ? <th scope="col">Kho</th> : null}
          {columns.lot ? <th scope="col">Số lô</th> : null}
          <th scope="col" className={styles.num}>
            Tồn
          </th>
          {columns.held ? (
            <th scope="col" className={styles.num}>
              Đang giữ
            </th>
          ) : null}
          <th scope="col" className={styles.num}>
            Khả dụng
          </th>
          <th scope="col">Đơn vị</th>
          {columns.incoming ? (
            <>
              <th scope="col" className={styles.num}>
                Đang về
              </th>
              <th scope="col">Ngày về</th>
            </>
          ) : null}
          <th scope="col">Tình trạng</th>
          {columns.discontinued ? <th scope="col">Ghi chú</th> : null}
        </tr>
      </thead>
      {groups.map((group, groupIdx) => {
        const estHeight = 46 + group.items.length * 46;
        // Bỏ qua nhóm đầu để phần nhìn thấy ngay khi mở trang không bị trì hoãn vẽ.
        const tbodyClass = groupIdx > 0 ? styles.deferredGroup : undefined;
        const tbodyStyle =
          groupIdx > 0 ? ({ '--group-h': `${estHeight}px` } as CSSProperties) : undefined;

        return (
          <tbody key={group.category} className={tbodyClass} style={tbodyStyle}>
            <tr className={styles.groupRow}>
              <th scope="colgroup" colSpan={colCount}>
                {group.label}
                <small>{group.items.length} món</small>
              </th>
            </tr>
            {group.items.map((item) => {
              const held = heldQty(item);
              const incomingQty = item.incoming?.qty ?? 0;
              return (
                <tr key={item.key} className={styles.itemRow} onClick={() => handleRowClick(item)}>
                  <td className={styles.nameCell}>
                    <button
                      type="button"
                      className={styles.nameBtn}
                      onClick={(event) => {
                        event.stopPropagation();
                        onSelectItem(item);
                      }}
                    >
                      {item.name}
                    </button>
                  </td>
                  {columns.warehouse ? (
                    <td className={styles.desktopOnly}>{item.warehouse}</td>
                  ) : null}
                  {columns.lot ? (
                    <td className={`${styles.lot} ${styles.desktopOnly}`}>
                      {formatLotsCell(item.lots)}
                    </td>
                  ) : null}
                  <td className={`${styles.num} ${styles.desktopOnly}`}>
                    {formatNumber(item.onHand)}
                  </td>
                  {columns.held ? (
                    <td className={`${styles.num} ${styles.desktopOnly}`}>
                      {held > 0 ? formatNumber(held) : ''}
                    </td>
                  ) : null}
                  <td className={`${styles.num} ${styles.available}`}>
                    {formatNumber(item.available)}
                  </td>
                  <td className={`${styles.unit} ${styles.unitCell}`}>{item.unit}</td>
                  {columns.incoming ? (
                    <>
                      <td className={`${styles.num} ${styles.desktopOnly}`}>
                        {incomingQty > 0 ? formatNumber(incomingQty) : ''}
                      </td>
                      <td className={styles.desktopOnly}>
                        {incomingQty > 0 ? formatDateVN(item.incoming?.date) : ''}
                      </td>
                    </>
                  ) : null}
                  <td className={styles.statusCell}>
                    <span className={`${styles.status} ${styles[item.status]}`}>
                      {STATUS_LABELS[item.status]}
                    </span>
                    {columns.warehouse ? (
                      <span className={styles.mobileMeta}>{item.warehouse}</span>
                    ) : null}
                    {item.discontinued ? (
                      <span className={styles.mobileMeta}>Ngưng sản xuất</span>
                    ) : null}
                  </td>
                  {columns.discontinued ? (
                    <td className={`${styles.note} ${styles.desktopOnly}`}>
                      {item.discontinued ? 'Ngưng sản xuất' : ''}
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        );
      })}
    </table>
  );
}
