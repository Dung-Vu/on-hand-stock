import { useState } from 'react';
import type { ArteCheckData } from '../api/client';
import { formatNumber } from '../catalog/select';
import { formatVietnamTime } from '../theme/tet/season';
import styles from './SupplierPage.module.css';

export interface ArteResultProps {
  reference: string;
  productName: string;
  imageUrl: string;
  batches: readonly string[];
  checkResult: ArteCheckData | null;
}

export function ArteResult({
  reference,
  productName,
  imageUrl,
  batches,
  checkResult,
}: ArteResultProps) {
  const [failedSrc, setFailedSrc] = useState('');
  const showImage = Boolean(imageUrl) && failedSrc !== imageUrl;

  return (
    <section className={styles.card} aria-label="Kết quả tra cứu ARTE">
      <h3 className={styles.resultTitle}>{productName || `Mã ${reference}`}</h3>

      {showImage ? (
        <img
          className={styles.image}
          src={imageUrl}
          alt={productName ? `Mẫu ${productName}` : `Mẫu ARTE ${reference}`}
          onError={() => setFailedSrc(imageUrl)}
        />
      ) : null}

      {batches.length > 0 ? (
        <>
          <h4 className={styles.subHeading}>Các lô hiện có tại ARTE ({batches.length} lô)</h4>
          <div className={styles.lots}>
            {batches.map((batch) => (
              <span key={batch} className={styles.lotTag}>
                Lô {batch}
              </span>
            ))}
          </div>
        </>
      ) : null}

      {checkResult ? (
        <div
          className={`${styles.statusBox} ${
            checkResult.available ? styles.statusOk : styles.statusBad
          }`}
        >
          <div className={styles.statusHead}>
            <strong className={styles.statusLabel}>
              {checkResult.available ? 'Đủ số lượng đáp ứng' : 'Không đủ số lượng'}
            </strong>
            <span className={styles.statusTime}>{formatVietnamTime(checkResult.checkedAt)}</span>
          </div>
          <p className={styles.statusCopy}>{checkResult.message}</p>
          <div className={styles.statusMeta}>
            <span>Lô hàng: {checkResult.batch || 'Toàn bộ'}</span>
            <span>Số lượng yêu cầu: {formatNumber(checkResult.amount)}</span>
          </div>
        </div>
      ) : null}
    </section>
  );
}
