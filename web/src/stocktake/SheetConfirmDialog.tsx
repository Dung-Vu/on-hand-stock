import { useEffect, useId, useState } from 'react';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import ui from '../ui/ui.module.css';
import { formatMonthVN, formatWarehouseHeading } from './sheet-select';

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
  const inputId = useId();
  const [typedWarehouse, setTypedWarehouse] = useState('');
  useEffect(() => setTypedWarehouse(''), [mode]);

  const deleting = mode === 'delete';
  const name = `${formatWarehouseHeading(warehouse)}, tháng ${formatMonthVN(month)}`;

  return (
    <ConfirmDialog
      open={mode !== null}
      title={`${deleting ? 'Xoá' : 'Chốt'} phiếu ${name}?`}
      confirmLabel={deleting ? 'Xoá phiếu' : 'Chốt phiếu'}
      busyLabel={deleting ? 'Đang xoá…' : 'Đang chốt…'}
      tone={deleting ? 'danger' : 'primary'}
      canConfirm={!deleting || typedWarehouse.trim() === warehouse}
      busy={busy}
      onConfirm={onConfirm}
      onClose={onClose}
    >
      {deleting ? (
        <>
          <p>Mọi số đếm trong phiếu sẽ mất hẳn, không lấy lại được.</p>
          <div className={ui.field}>
            <label htmlFor={inputId}>Gõ “{warehouse}” để xác nhận</label>
            <input
              id={inputId}
              type="text"
              className={ui.input}
              value={typedWarehouse}
              autoComplete="off"
              readOnly={busy}
              onChange={(event) => setTypedWarehouse(event.target.value)}
            />
          </div>
        </>
      ) : (
        <>
          <p>
            {uncounted > 0
              ? `Còn ${uncounted} trên ${total} món chưa đếm.`
              : `Đã đếm đủ ${total} món.`}
          </p>
          <p>Chốt xong thì không sửa số được nữa, chỉ quản trị mới mở lại được.</p>
        </>
      )}
    </ConfirmDialog>
  );
}
