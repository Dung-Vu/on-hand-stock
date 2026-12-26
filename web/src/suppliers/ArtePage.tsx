import { useId, useState } from 'react';
import { checkArteStock, fetchArteBatches, type ArteCheckData } from '../api/client';
import { ArteResult } from './ArteResult';
import styles from './SupplierPage.module.css';

export function ArtePage() {
  const refId = useId();
  const batchId = useId();
  const amountId = useId();

  const [reference, setReference] = useState('');
  const [searchedRef, setSearchedRef] = useState('');
  const [productName, setProductName] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [batches, setBatches] = useState<string[]>([]);
  const [selectedBatch, setSelectedBatch] = useState('');
  const [amountInput, setAmountInput] = useState('1');
  const [loadingBatches, setLoadingBatches] = useState(false);
  const [checkingStock, setCheckingStock] = useState(false);
  const [checkResult, setCheckResult] = useState<ArteCheckData | null>(null);
  const [errorMessage, setErrorMessage] = useState('');

  const busy = loadingBatches || checkingStock;

  const handleSearchBatches = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = reference.trim();
    if (!trimmed) {
      setErrorMessage('Vui lòng nhập mã sản phẩm ARTE');
      return;
    }

    setSearchedRef(trimmed);
    setLoadingBatches(true);
    setErrorMessage('');
    setCheckResult(null);
    setBatches([]);
    setSelectedBatch('');
    setProductName('');
    setImageUrl('');

    try {
      const data = await fetchArteBatches(trimmed);
      setBatches(data.batches || []);
      setProductName(data.productName || '');
      setImageUrl(data.imageUrl || '');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể tra cứu lô hàng từ ARTE');
    } finally {
      setLoadingBatches(false);
    }
  };

  const handleCheckStock = async (event: React.FormEvent) => {
    event.preventDefault();
    const numericAmount = Number(amountInput);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 100000) {
      setErrorMessage('Vui lòng nhập số lượng lớn hơn 0 và không vượt quá 100.000');
      return;
    }

    setCheckingStock(true);
    setErrorMessage('');
    setCheckResult(null);

    try {
      const res = await checkArteStock({
        reference: searchedRef,
        batch: selectedBatch,
        amount: numericAmount,
      });
      setCheckResult(res);
      if (res.productName) setProductName(res.productName);
      if (res.imageUrl) setImageUrl(res.imageUrl);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể kiểm tra tồn kho');
    } finally {
      setCheckingStock(false);
    }
  };

  const liveStatus = loadingBatches
    ? 'Đang tìm kiếm lô hàng từ ARTE…'
    : checkingStock
      ? 'Đang kiểm tra tồn kho từ ARTE…'
      : checkResult
        ? `Kết quả: ${checkResult.available ? 'Còn hàng' : 'Không đủ số lượng'}. ${checkResult.message}`
        : '';

  const hasPreview = Boolean(productName || batches.length > 0 || checkResult);

  return (
    <main id="main-content" className={`wrap ${styles.page}`} tabIndex={-1}>
      <div className={styles.column}>
        <section className={styles.card}>
          <h2 className={styles.heading}>Tra tồn kho ARTE</h2>
          <p className={styles.lead}>
            Kiểm tra trực tiếp từ hệ thống ARTE International theo mã thiết kế, số lô và số lượng
            cần đặt.
          </p>

          <div className="sr-only" aria-live="polite">
            {liveStatus}
          </div>

          <form className={styles.form} onSubmit={handleSearchBatches}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor={refId}>
                Mã sản phẩm (Reference)
              </label>
              <div className={styles.row}>
                <input
                  id={refId}
                  type="text"
                  className={styles.input}
                  value={reference}
                  placeholder="Nhập mã sản phẩm (VD: 60741)"
                  autoComplete="off"
                  disabled={busy}
                  onChange={(event) => setReference(event.target.value)}
                />
                <button type="submit" className={styles.primaryBtn} disabled={busy}>
                  {loadingBatches ? 'Đang tìm…' : 'Tìm lô hàng'}
                </button>
              </div>
            </div>
          </form>

          {errorMessage ? (
            <div role="alert" className={styles.alert}>
              {errorMessage}
            </div>
          ) : null}

          {batches.length > 0 ? (
            <form className={`${styles.form} ${styles.divider}`} onSubmit={handleCheckStock}>
              <div className={styles.gridTwo}>
                <div className={styles.field}>
                  <label className={styles.label} htmlFor={batchId}>
                    Chọn số lô
                  </label>
                  <select
                    id={batchId}
                    className={styles.select}
                    value={selectedBatch}
                    disabled={checkingStock}
                    onChange={(event) => {
                      setSelectedBatch(event.target.value);
                      setCheckResult(null);
                    }}
                  >
                    <option value="">Không chọn lô — kiểm tra toàn bộ</option>
                    {batches.map((batch) => (
                      <option key={batch} value={batch}>
                        Lô {batch}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={styles.field}>
                  <label className={styles.label} htmlFor={amountId}>
                    Số lượng cần đặt
                  </label>
                  <input
                    id={amountId}
                    type="number"
                    min="0.01"
                    max="100000"
                    step="any"
                    className={styles.input}
                    value={amountInput}
                    disabled={checkingStock}
                    onChange={(event) => setAmountInput(event.target.value)}
                  />
                </div>
              </div>

              <button type="submit" className={styles.primaryBtn} disabled={checkingStock}>
                {checkingStock ? 'Đang kiểm tra tồn kho…' : 'Kiểm tra khả dụng'}
              </button>
            </form>
          ) : null}
        </section>

        {hasPreview ? (
          <ArteResult
            reference={searchedRef}
            productName={productName}
            imageUrl={imageUrl}
            batches={batches}
            checkResult={checkResult}
          />
        ) : null}
      </div>
    </main>
  );
}
