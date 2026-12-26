import { useEffect, useState } from 'react';
import styles from './SaveStatus.module.css';

/** Quá lâu mà vẫn còn món chờ gửi thì coi là chưa lưu được và cho bấm gửi lại. */
const SLOW_AFTER_MS = 4_000;

export interface SaveStatusProps {
  pendingCount: number;
  online: boolean;
  onRetry: () => void;
}

/** Luôn chiếm đúng một dòng ở thanh dính nên đổi trạng thái không làm nhảy bảng. */
export function SaveStatus({ pendingCount, online, onRetry }: SaveStatusProps) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (pendingCount === 0) {
      setSlow(false);
      return;
    }
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [pendingCount]);

  let tone = styles.saved;
  let text = 'Đã lưu';
  if (!online) {
    tone = styles.waiting;
    text = pendingCount > 0 ? `Mất mạng, giữ ${pendingCount} món trên máy` : 'Mất mạng, cứ đếm tiếp';
  } else if (pendingCount > 0) {
    tone = slow ? styles.waiting : styles.saving;
    text = slow ? `${pendingCount} món chưa lưu` : 'Đang lưu…';
  }

  return (
    <div className={styles.status}>
      <span role="status" className={tone}>
        {text}
      </span>
      {online && slow ? (
        <button type="button" onClick={onRetry}>
          Gửi lại
        </button>
      ) : null}
    </div>
  );
}
