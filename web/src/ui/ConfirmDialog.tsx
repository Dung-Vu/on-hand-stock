import { useEffect, useId, useRef, type ReactNode } from 'react';
import { attachBackdropDismissFallback } from '../catalog/clipboard';
import styles from './ConfirmDialog.module.css';
import ui from './ui.module.css';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  busyLabel: string;
  tone?: 'primary' | 'danger';
  canConfirm?: boolean;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/** Hộp xác nhận nổi giữa màn; Enter là nút chính, Esc hoặc bấm ra ngoài là huỷ. */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  busyLabel,
  tone = 'primary',
  canConfirm = true,
  busy,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    return dialog ? attachBackdropDismissFallback(dialog) : undefined;
  }, []);

  const closedByProp: Record<string, string> = { closedby: 'any' };

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      {...closedByProp}
    >
      {open ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (canConfirm && !busy) onConfirm();
          }}
        >
          <div className={styles.body}>
            <h2 id={titleId}>{title}</h2>
            {children}
          </div>
          <div className={styles.actions}>
            <button
              type="button"
              className={ui.btn}
              disabled={busy}
              onClick={() => dialogRef.current?.close()}
            >
              Huỷ
            </button>
            <button
              type="submit"
              className={`${ui.btn} ${ui[tone]}`}
              disabled={!canConfirm || busy}
            >
              {busy ? busyLabel : confirmLabel}
            </button>
          </div>
        </form>
      ) : null}
    </dialog>
  );
}
