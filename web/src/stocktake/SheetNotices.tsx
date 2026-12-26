import ui from '../ui/ui.module.css';
import type { DroppedItemNotice } from './save-queue';
import styles from './SheetPage.module.css';

export interface SheetNoticesProps {
  droppedNotices: readonly DroppedItemNotice[];
  noticeError: string;
  onDismissDropped: () => void;
}

/** Chỉ hiện khi máy chủ từ chối: có món bị bỏ, hoặc chốt, mở, xoá phiếu không được. */
export function SheetNotices({ droppedNotices, noticeError, onDismissDropped }: SheetNoticesProps) {
  if (droppedNotices.length === 0 && !noticeError) return null;

  return (
    <div className={`wrap ${styles.notices}`} data-print="hide">
      {droppedNotices.length > 0 ? (
        <div role="alert" className={`${ui.alert} ${styles.dropped}`}>
          <div>
            <b>{droppedNotices.length} món không lưu được:</b>
            <ul>
              {droppedNotices.map((item, index) => (
                <li key={`${item.productId}-${index}`}>{item.message}</li>
              ))}
            </ul>
          </div>
          <button type="button" className={ui.btn} onClick={onDismissDropped}>
            Đóng
          </button>
        </div>
      ) : null}
      {noticeError ? (
        <p role="alert" className={ui.alert}>
          {noticeError}
        </p>
      ) : null}
    </div>
  );
}
