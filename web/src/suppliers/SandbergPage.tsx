import { useId, useRef, useState } from 'react';
import { fetchGimmerstaStock, type GimmerstaStockData } from '../api/client';
import styles from './SupplierPage.module.css';

const ALLOWED_IMAGE_PREFIX = 'https://res.cloudinary.com/gimmersta-wallpaper/';

function formatProductionStatus(raw: string | undefined): string {
  const trimmed = raw?.trim();
  if (!trimmed) return 'Sản xuất theo yêu cầu';
  if (/^Produced on demand in 2-3 days$/i.test(trimmed)) {
    return 'Sản xuất theo yêu cầu trong 2–3 ngày';
  }
  return trimmed;
}

function isSafeExternalUrl(url: string | undefined): url is string {
  return typeof url === 'string' && (url.startsWith('https://') || url.startsWith('http://'));
}

export function SandbergPage() {
  const inputId = useId();
  const [productInput, setProductInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<GimmerstaStockData | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [imageHidden, setImageHidden] = useState(false);
  const requestSeqRef = useRef(0);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = productInput.trim();
    const seq = ++requestSeqRef.current;

    setResult(null);
    setErrorMessage('');
    setImageHidden(false);

    if (!trimmed) {
      setErrorMessage('Vui lòng nhập mã hoặc link sản phẩm.');
      return;
    }

    setLoading(true);
    try {
      const data = await fetchGimmerstaStock(trimmed);
      if (seq !== requestSeqRef.current) return;
      setResult(data);
    } catch (err: unknown) {
      if (seq !== requestSeqRef.current) return;
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Không thể tra cứu Gimmersta lúc này. Vui lòng thử lại sau.'
      );
    } finally {
      if (seq === requestSeqRef.current) setLoading(false);
    }
  };

  const showImage =
    Boolean(result?.imageUrl?.startsWith(ALLOWED_IMAGE_PREFIX)) && !imageHidden;

  return (
    <main id="main-content" className={`wrap ${styles.page}`} tabIndex={-1}>
      <div className={styles.column}>
        <section className={styles.card}>
          <h2 className={styles.heading}>Tra Sandberg &amp; Rebel Walls</h2>
          <p className={styles.lead}>
            Nhập mã sản phẩm (ví dụ 805-21) hoặc đường dẫn chi tiết. Số cuộn hiển thị là mức tối đa
            của một lô tự chọn.
          </p>

          <form className={styles.form} onSubmit={handleSubmit}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor={inputId}>
                Mã hoặc đường dẫn sản phẩm
              </label>
              <div className={styles.row}>
                <input
                  id={inputId}
                  type="text"
                  className={styles.input}
                  value={productInput}
                  placeholder="Mã sản phẩm (VD: 805-21) hoặc link /products/…"
                  autoComplete="off"
                  disabled={loading}
                  onChange={(event) => setProductInput(event.target.value)}
                />
                <button type="submit" className={styles.primaryBtn} disabled={loading}>
                  {loading ? 'Đang tra cứu…' : 'Kiểm tra'}
                </button>
              </div>
            </div>
          </form>

          {errorMessage ? (
            <div role="alert" className={styles.alert}>
              {errorMessage}
            </div>
          ) : null}
        </section>

        {result ? (
          <section className={styles.card} aria-live="polite" aria-label="Kết quả tra Sandberg">
            <h3 className={styles.resultTitle}>
              {result.article} — {result.name}
            </h3>

            {showImage && result.imageUrl ? (
              <img
                className={styles.image}
                src={result.imageUrl}
                alt={`Mẫu Gimmersta ${result.article} — ${result.name}`}
                loading="lazy"
                onError={() => setImageHidden(true)}
              />
            ) : null}

            {result.collection ? (
              <p className={styles.metaText}>Bộ sưu tập: {result.collection}</p>
            ) : null}

            {result.status === 'in_stock' ? (
              <div className={`${styles.statusBox} ${styles.statusOk}`}>
                <dl className={styles.dl}>
                  <dt>Tồn tối đa theo lô tự chọn</dt>
                  <dd>{result.rolls} Roll</dd>
                  {(result.batches ?? []).map((item) => (
                    <div key={item.batch} style={{ display: 'contents' }}>
                      <dt>Lô {item.batch}</dt>
                      <dd>{item.rolls === null ? 'Không rõ số cuộn' : `${item.rolls} Roll`}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : (
              <div className={styles.statusBox}>
                <dl className={styles.dl}>
                  <dt>Trạng thái</dt>
                  <dd>{formatProductionStatus(result.productionMessage)}</dd>
                  <dt>Lưu ý</dt>
                  <dd>Sản xuất theo yêu cầu; không có số cuộn tồn kho để cam kết giao ngay.</dd>
                </dl>
              </div>
            )}

            {isSafeExternalUrl(result.productUrl) ? (
              <a
                className={styles.externalLink}
                href={result.productUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Mở trang sản phẩm trên Gimmersta
              </a>
            ) : null}
          </section>
        ) : null}
      </div>
    </main>
  );
}
