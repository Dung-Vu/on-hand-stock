import ui from '../ui/ui.module.css';

export interface SheetActionsProps {
  locked: boolean;
  isAdmin: boolean;
  /** Còn số chưa gửi được thì chưa cho chốt. */
  lockBlocked: boolean;
  busy: boolean;
  exporting: boolean;
  hasLines: boolean;
  onRequestLock: () => void;
  onUnlock: () => void;
  onRequestDelete: () => void;
  onExport: () => void;
  onPrint: () => void;
}

/** Máy tính đặt ở đầu phiếu, điện thoại đặt dưới bảng. */
export function SheetActions(props: SheetActionsProps) {
  const { locked, isAdmin, lockBlocked, busy, exporting, hasLines } = props;
  return (
    <>
      <button
        type="button"
        className={ui.btn}
        disabled={exporting || !hasLines}
        onClick={props.onExport}
      >
        {exporting ? 'Đang xuất…' : 'Xuất Excel'}
      </button>
      <button type="button" className={ui.btn} disabled={!hasLines} onClick={props.onPrint}>
        In phiếu
      </button>
      {!locked ? (
        <button
          type="button"
          className={`${ui.btn} ${ui.primary}`}
          disabled={lockBlocked || busy}
          title={lockBlocked ? 'Còn món chưa lưu nên chưa chốt được' : undefined}
          onClick={props.onRequestLock}
        >
          Chốt phiếu
        </button>
      ) : isAdmin ? (
        <>
          <button type="button" className={ui.btn} disabled={busy} onClick={props.onUnlock}>
            Mở lại phiếu
          </button>
          <button
            type="button"
            className={`${ui.btn} ${ui.dangerText}`}
            disabled={busy}
            onClick={props.onRequestDelete}
          >
            Xoá phiếu
          </button>
        </>
      ) : null}
    </>
  );
}
