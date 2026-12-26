import { useRef } from 'react';
import type { SheetLine } from '@shared/stocktake';
import { CountRow } from './CountRow';
import type { PendingMap } from './pending';
import type { SheetLineGroup } from './sheet-select';
import styles from './SheetTable.module.css';

export interface SheetTableProps {
  warehouse: string;
  groups: readonly SheetLineGroup[];
  flatOrder: readonly SheetLine[];
  locked: boolean;
  pending: PendingMap;
  onSaveCount: (productId: number, countedQty: number | null) => void;
  onSaveNote: (productId: number, note: string) => void;
  onFocusChange: (productId: number, active: boolean) => void;
}

export function SheetTable({
  warehouse,
  groups,
  flatOrder,
  locked,
  pending,
  onSaveCount,
  onSaveNote,
  onFocusChange,
}: SheetTableProps) {
  const inputRefs = useRef<Map<number, HTMLInputElement | null>>(new Map());

  return (
    <table className={styles.table}>
      <caption className="sr-only">Chi tiết phiếu kiểm kho {warehouse}</caption>
      <colgroup>
        <col />
        <col className={styles.colSystem} />
        <col className={styles.colUnit} />
        <col className={styles.colCount} />
        <col className={styles.colDiff} />
        <col className={styles.colNote} />
        <col className={styles.colBy} />
      </colgroup>
      <thead>
        <tr>
          <th scope="col">Sản phẩm</th>
          <th scope="col">Hệ thống</th>
          <th scope="col">Đơn vị</th>
          <th scope="col">Đếm được</th>
          <th scope="col">Lệch</th>
          <th scope="col">Ghi chú</th>
          <th scope="col">Người đếm</th>
        </tr>
      </thead>
      {groups.map((group) => (
        <tbody key={group.category}>
          <tr className={styles.group}>
            <th scope="colgroup" colSpan={7}>
              {group.label}
              <small>
                đã đếm {group.counted}/{group.items.length}
              </small>
            </th>
          </tr>
          {group.items.map((line) => (
            <CountRow
              key={line.productId}
              line={line}
              locked={locked}
              isPending={line.productId in pending}
              inputRef={(el) => {
                if (el) inputRefs.current.set(line.productId, el);
                else inputRefs.current.delete(line.productId);
              }}
              onSaveCount={onSaveCount}
              onSaveNote={onSaveNote}
              onAdvanceNext={() => {
                const pos = flatOrder.findIndex((i) => i.productId === line.productId);
                const next = flatOrder[pos + 1];
                if (!next) return;
                const target = inputRefs.current.get(next.productId);
                target?.focus();
                target?.select();
              }}
              onFocusChange={onFocusChange}
            />
          ))}
        </tbody>
      ))}
    </table>
  );
}
