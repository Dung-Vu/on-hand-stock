import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import type { StockItem } from '@shared/catalog';
import { LatKnot } from '../theme/tet/LatKnot';
import { formatDateVN } from '../theme/tet/season';
import {
  attachBackdropDismissFallback,
  buildItemSummary,
  copyTextWithFallback,
} from './clipboard';
import { formatCategoryLabel } from './category-labels';
import { splitItemName, unitLabel } from './item-text';
import { formatNumber, heldQty } from './select';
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
  const itemKey = item?.key;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [copyFeedback, setCopyFeedback] = useState<{ text: string; ok: boolean } | null>(null);
  const lastAnnouncementRef = useRef('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!itemKey) {
      if (dialog.open) dialog.close();
      return;
    }
    if (!dialog.open) dialog.showModal();
    // Focus vào chính hộp: mới mở thì không có vòng focus thừa, nhảy sang kho khác thì
    // dòng vừa bấm đã biến mất nên phải kéo focus về lại trong hộp.
    dialog.focus();
  }, [itemKey]);

  useEffect(() => {
    const dialog = dialogRef.current;
    return dialog ? attachBackdropDismissFallback(dialog) : undefined;
  }, []);

  useEffect(() => {
    setCopyFeedback(null);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [itemKey]);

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
          <ItemSummary item={item} titleId={titleId} isTet={isTet} />

          <div className={styles.tray}>
            <ItemDetails
              key={item.key}
              item={item}
              otherWarehouses={otherWarehouses}
              onSelectOther={onSelectOther}
            />
            <div className={styles.actions}>
              <span role="status" className={copyFeedback?.ok === false ? styles.copyError : undefined}>
                {copyFeedback?.text ?? ''}
              </span>
              <button type="button" className={styles.btn} onClick={handleCopy}>
                Sao chép
              </button>
              <button
                type="button"
                className={`${styles.btn} ${styles.primary}`}
                onClick={() => dialogRef.current?.close()}
              >
                Đóng
              </button>
            </div>
          </div>
        </>
      ) : null}
    </dialog>
  );
}

interface ItemSummaryProps {
  item: StockItem;
  titleId: string;
  isTet: boolean;
}

function ItemSummary({ item, titleId, isTet }: ItemSummaryProps) {
  const { prefix, model, spec } = splitItemName(item.name);
  const available = formatNumber(item.available);

  return (
    <header className={styles.summary}>
      <p className={styles.category}>
        {isTet ? (
          <span className={styles.lat}>
            <LatKnot company={item.company} />
          </span>
        ) : null}
        {formatCategoryLabel(item.category)}
      </p>
      <h2 id={titleId} className={styles.title}>
        <span className={styles.prefix}>{prefix}</span>
        <b>{model}</b>
        <span className={styles.spec}>{spec}</span>
      </h2>
      <dl className={styles.stock}>
        <div>
          <dt>Kho</dt>
          <dd className={styles.warehouse}>{item.warehouse}</dd>
        </div>
        <div className={styles.available}>
          <dt>Khả dụng</dt>
          <dd style={{ '--digits': available.length } as CSSProperties}>
            <b>{available}</b> <span>{unitLabel(item.unit)}</span>
          </dd>
        </div>
      </dl>
    </header>
  );
}

interface ItemDetailsProps {
  item: StockItem;
  otherWarehouses: readonly StockItem[];
  onSelectOther: (item: StockItem) => void;
}

function ItemDetails({ item, otherWarehouses, onSelectOther }: ItemDetailsProps) {
  const held = heldQty(item);
  const incoming = item.incoming && item.incoming.qty > 0 ? item.incoming : null;

  return (
    <div className={styles.details} role="group" aria-label="Chi tiết tồn kho" tabIndex={0}>
      <dl className={styles.stats}>
        <div>
          <dt>Tồn</dt>
          <dd>{formatNumber(item.onHand)}</dd>
        </div>
        {held > 0 ? (
          <div>
            <dt>Đang giữ</dt>
            <dd>{formatNumber(held)}</dd>
          </div>
        ) : null}
      </dl>

      {incoming ? (
        <dl className={styles.stats}>
          <div>
            <dt>Đang về</dt>
            <dd>{formatNumber(incoming.qty)}</dd>
          </div>
          <div>
            <dt>Ngày về</dt>
            <dd>{incoming.date ? formatDateVN(incoming.date) : 'Chưa rõ'}</dd>
          </div>
        </dl>
      ) : null}

      {item.discontinued ? <p className={styles.discontinued}>Ngưng sản xuất</p> : null}

      {otherWarehouses.length > 0 ? (
        <section>
          <h3 className={styles.sectionTitle}>Ở kho khác</h3>
          <table className={styles.others}>
            <thead>
              <tr>
                <th scope="col">Kho</th>
                <th scope="col">Khả dụng</th>
                <th scope="col">Tồn</th>
              </tr>
            </thead>
            <tbody>
              {otherWarehouses.map((other) => (
                <tr key={other.key}>
                  <th scope="row">
                    <button type="button" onClick={() => onSelectOther(other)}>
                      {other.warehouse}
                    </button>
                  </th>
                  <td>{formatNumber(other.available)}</td>
                  <td>{formatNumber(other.onHand)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {item.lots.length > 0 ? (
        <section>
          <h3 className={styles.sectionTitle}>{item.lots.length} số lô</h3>
          <ul className={styles.lots}>
            {item.lots.map((lot) => (
              <li key={lot}>{lot}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
