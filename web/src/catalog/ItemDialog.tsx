import { useEffect, useId, useRef, useState } from 'react';
import type { StockItem } from '@shared/catalog';
import { FlowerIcon } from '../theme/tet/Flower';
import { formatDateVN } from '../theme/tet/season';
import {
  attachBackdropDismissFallback,
  buildItemSummary,
  copyTextWithFallback,
} from './clipboard';
import { formatCategoryLabel, formatNumber, heldQty } from './select';
import styles from './ItemDialog.module.css';

export interface ItemDialogProps {
  item: StockItem | null;
  otherWarehouses: readonly StockItem[];
  isTet: boolean;
  onSelectOther: (item: StockItem) => void;
  onClose: () => void;
}

export function ItemDialog({
  item,
  otherWarehouses,
  isTet,
  onSelectOther,
  onClose,
}: ItemDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [copyFeedback, setCopyFeedback] = useState<{ text: string; ok: boolean } | null>(null);
  const lastAnnouncementRef = useRef('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (item && !dialog.open) {
      dialog.showModal();
      // Đặt focus ban đầu vào chính hộp (tabIndex=-1, không viền) để tránh vòng focus thừa khi mới mở.
      dialog.focus();
    } else if (!item && dialog.open) {
      dialog.close();
    }
  }, [item]);

  useEffect(() => {
    const dialog = dialogRef.current;
    return dialog ? attachBackdropDismissFallback(dialog) : undefined;
  }, []);

  useEffect(() => {
    setCopyFeedback(null);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [item?.key]);

  const handleCopy = async () => {
    if (!item) return;
    const ok = await copyTextWithFallback(buildItemSummary(item));
    let message = ok ? 'Đã sao chép' : 'Không sao chép được';
    if (message === lastAnnouncementRef.current) message += '\u00A0';
    lastAnnouncementRef.current = message;
    setCopyFeedback({ text: message, ok });
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopyFeedback(null), 2200);
  };

  const closedByProp: Record<string, string> = { closedby: 'any' };
  const held = item ? heldQty(item) : 0;
  const availPercent =
    item && item.onHand > 0 ? Math.max(0, Math.min(100, (item.available / item.onHand) * 100)) : 0;
  const flowerKind = item?.company === 'ordinaire' ? 'dao' : 'mai';

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      tabIndex={-1}
      aria-labelledby={titleId}
      onClose={onClose}
      {...closedByProp}
    >
      {item ? (
        <>
          <header className={isTet ? styles.header : `${styles.header} ${styles.headerPlain}`}>
            {isTet ? <FlowerIcon kind={flowerKind} large className={styles.headerFlower} /> : null}
            <h1 id={titleId} className={styles.title}>
              {item.name}
            </h1>
            <p className={styles.subtitle}>
              {item.warehouse}, {formatCategoryLabel(item.category)}
              {item.discontinued ? ' · Ngưng sản xuất' : ''}
            </p>
          </header>

          <section className={styles.content}>
            <div className={styles.big}>
              <b className={styles.bigValue}>{formatNumber(item.available)}</b>
              <span>{item.unit} giao được ngay</span>
            </div>

            {item.onHand > 0 ? (
              <div className={styles.meter} aria-hidden="true">
                <i className={styles.meterFill} style={{ width: `${availPercent}%` }} />
              </div>
            ) : null}

            <dl className={styles.stats}>
              <dt>Tồn thực tế</dt>
              <dd>{formatNumber(item.onHand)}</dd>
              <dt>Đang giữ</dt>
              <dd>{formatNumber(held)}</dd>
              {item.incoming && item.incoming.qty > 0 ? (
                <>
                  <dt>Đang về</dt>
                  <dd>
                    {formatNumber(item.incoming.qty)} {item.unit}
                  </dd>
                  <dt>Ngày về</dt>
                  <dd>{item.incoming.date ? formatDateVN(item.incoming.date) : 'Chưa rõ'}</dd>
                </>
              ) : null}
            </dl>

            {item.lots.length > 0 ? (
              <>
                <h2 className={styles.sectionTitle}>{item.lots.length} số lô</h2>
                <div className={styles.lots} aria-label="Danh sách số lô">
                  {item.lots.map((lot) => (
                    <span key={lot} className={styles.lotTag}>
                      {lot}
                    </span>
                  ))}
                </div>
              </>
            ) : null}

            {otherWarehouses.length > 0 ? (
              <>
                <h2 className={styles.sectionTitle}>Ở kho khác</h2>
                <ul className={styles.otherList}>
                  {otherWarehouses.map((other) => (
                    <li key={other.key}>
                      <button
                        type="button"
                        className={styles.otherBtn}
                        onClick={() => onSelectOther(other)}
                      >
                        <span>{other.warehouse}</span>
                        <span className={styles.otherQty}>
                          Khả dụng {formatNumber(other.available)} / Tồn {formatNumber(other.onHand)}{' '}
                          {other.unit}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </section>

          <div className={styles.actions}>
            <button type="button" className={`${styles.btn} ${styles.primary}`} onClick={handleCopy}>
              Sao chép
            </button>
            <button
              type="button"
              className={styles.btn}
              onClick={() => dialogRef.current?.close()}
            >
              Đóng
            </button>
            <span
              role="status"
              className={
                copyFeedback && !copyFeedback.ok
                  ? `${styles.copyStatus} ${styles.copyError}`
                  : styles.copyStatus
              }
            >
              {copyFeedback?.text ?? ''}
            </span>
          </div>
        </>
      ) : null}
    </dialog>
  );
}
