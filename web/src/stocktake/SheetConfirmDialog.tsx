import { useEffect, useId, useRef, useState } from 'react';
import { attachBackdropDismissFallback } from '../catalog/clipboard';
import { formatMonthVN, formatWarehouseHeading } from './sheet-select';
import styles from './SheetConfirmDialog.module.css';

export type ConfirmDialogMode = 'lock' | 'delete' | null;

export interface SheetConfirmDialogProps {
  mode: ConfirmDialogMode;
  warehouse: string;
  month: string;
  total: number;
  uncounted: number;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function SheetConfirmDialog({
  mode,
  warehouse,
  month,
  total,
  uncounted,
  busy,
  onConfirm,
  onClose,
}: SheetConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const confirmInputId = useId();
  const [typedWarehouse, setTypedWarehouse] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (mode && !dialog.open) {
      setTypedWarehouse('');
      dialog.showModal();
    } else if (!mode && dialog.open) {
      dialog.close();
    }
  }, [mode]);

  useEffect(() => {
    const dialog = dialogRef.current;
    return dialog ? attachBackdropDismissFallback(dialog) : undefined;
  }, []);

  const closedByProp: Record<string, string> = { closedby: 'any' };
  const canDelete = typedWarehouse.trim() === warehouse;
  const headingLabel = `${formatWarehouseHeading(warehouse)}, tháng ${formatMonthVN(month)}`;

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      {...closedByProp}
    >
      {mode === 'lock' ? (
        <>
          <div className={styles.body}>
            <h1 id={titleId} className={styles.title}>
              Chốt phiếu {headingLabel}?
            </h1>
            <p className={styles.copy}>
              {uncounted > 0
                ? `Phiếu còn ${uncounted}/${total} món chưa đếm. Sau khi chốt sẽ khoá toàn bộ ô nhập, chỉ quản trị mới mở lại được.`
                : `Tất cả ${total} món đã được đếm. Sau khi chốt sẽ khoá toàn bộ ô nhập, chỉ quản trị mới mở lại được.`}
            </p>
          </div>
          <div className={styles.actions}>
            <button
              type="button"
              className={`${styles.btn} ${styles.primary}`}
              disabled={busy}
              onClick={onConfirm}
            >
              {busy ? 'Đang chốt…' : 'Chốt phiếu'}
            </button>
            <button
              type="button"
              className={styles.btn}
              disabled={busy}
              onClick={() => dialogRef.current?.close()}
            >
              Huỷ
            </button>
          </div>
        </>
      ) : mode === 'delete' ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (canDelete && !busy) onConfirm();
          }}
        >
          <div className={styles.body}>
            <h1 id={titleId} className={styles.title}>
              Xoá phiếu {headingLabel}?
            </h1>
            <p className={styles.copy}>
              Thao tác này xoá hẳn phiếu kiểm kho và mọi số đếm bên trong, không thể khôi phục.
            </p>
            <div className={styles.inputWrap}>
              <label className={styles.label} htmlFor={confirmInputId}>
                Gõ đúng tên kho “{warehouse}” để xác nhận
              </label>
              <input
                id={confirmInputId}
                type="text"
                className={styles.input}
                value={typedWarehouse}
                autoComplete="off"
                disabled={busy}
                onChange={(event) => setTypedWarehouse(event.target.value)}
              />
            </div>
          </div>
          <div className={styles.actions}>
            <button
              type="submit"
              className={`${styles.btn} ${styles.danger}`}
              disabled={!canDelete || busy}
            >
              {busy ? 'Đang xoá…' : 'Xoá phiếu'}
            </button>
            <button
              type="button"
              className={styles.btn}
              disabled={busy}
              onClick={() => dialogRef.current?.close()}
            >
              Huỷ
            </button>
          </div>
        </form>
      ) : null}
    </dialog>
  );
}
