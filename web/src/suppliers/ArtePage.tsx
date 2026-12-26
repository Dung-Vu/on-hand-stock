import { useId, useState } from 'react';
import {
  checkArteStock,
  fetchArteBatches,
  isInputError,
  type ArteBatchesData,
  type ArteCheckData,
} from '../api/client';
import { formatNumber } from '../catalog/select';
import { formatVietnamTime } from '../theme/tet/season';
import ui from '../ui/ui.module.css';
import { SupplierLayout, SupplierResult, type SupplierFailure } from './SupplierLayout';
import styles from './SupplierPage.module.css';

const MAX_AMOUNT = 100_000;

export function ArtePage() {
  const refId = useId();
  const batchId = useId();
  const amountId = useId();

  const [reference, setReference] = useState('');
  const [found, setFound] = useState<ArteBatchesData | null>(null);
  const [batch, setBatch] = useState('');
  const [amount, setAmount] = useState('1');
  const [check, setCheck] = useState<ArteCheckData | null>(null);
  const [loadingText, setLoadingText] = useState('');
  const [failure, setFailure] = useState<SupplierFailure | null>(null);

  const busy = Boolean(loadingText);
  const batches = found?.batches ?? [];

  const run = async (text: string, task: () => Promise<void>) => {
    setLoadingText(text);
    setFailure(null);
    setCheck(null);
    try {
      await task();
    } catch (err: unknown) {
      setFailure({
        message: err instanceof Error ? err.message : 'Chưa tra được ARTE lúc này.',
        retry: isInputError(err) ? null : () => void run(text, task),
      });
    } finally {
      setLoadingText('');
    }
  };

  const searchBatches = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const code = reference.trim();
    if (!code) {
      setFailure({ message: 'Nhập mã sản phẩm ARTE trước đã.', retry: null });
      return;
    }
    setFound(null);
    setBatch('');
    void run('Đang hỏi ARTE, có khi mất tới một phút.', async () => {
      const data = await fetchArteBatches(code);
      setFound({ ...data, reference: code, batches: data.batches ?? [] });
    });
  };

  const checkAmount = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !found) return;
    const wanted = Number(amount.replace(',', '.'));
    if (!amount.trim() || !Number.isFinite(wanted) || wanted <= 0 || wanted > MAX_AMOUNT) {
      setFailure({ message: 'Số lượng phải lớn hơn 0 và không quá 100.000.', retry: null });
      return;
    }
    void run('Đang hỏi ARTE còn đủ số lượng không.', async () => {
      const data = await checkArteStock({ reference: found.reference, batch, amount: wanted });
      setCheck(data);
      setFound((prev) =>
        prev
          ? {
              ...prev,
              productName: data.productName || prev.productName,
              imageUrl: data.imageUrl || prev.imageUrl,
            }
          : prev
      );
    });
  };

  return (
    <SupplierLayout
      title="Tra tồn ARTE"
      hint="Nhập mã để xem các lô đang có tại ARTE."
      loadingText={loadingText}
      failure={failure}
      form={
        <>
          <form onSubmit={searchBatches}>
            <div className={ui.field}>
              <label htmlFor={refId}>Mã sản phẩm</label>
              <div className={styles.inline}>
                <input
                  id={refId}
                  type="text"
                  className={ui.input}
                  value={reference}
                  placeholder="Ví dụ 60741"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  enterKeyHint="search"
                  readOnly={busy}
                  onChange={(event) => setReference(event.target.value)}
                />
                <button type="submit" className={`${ui.btn} ${ui.primary}`} disabled={busy}>
                  Tìm lô
                </button>
              </div>
            </div>
          </form>

          {batches.length > 0 ? (
            <form className={styles.second} onSubmit={checkAmount}>
              <div className={ui.field}>
                <label htmlFor={batchId}>Số lô</label>
                <select
                  id={batchId}
                  className={ui.input}
                  value={batch}
                  disabled={busy}
                  onChange={(event) => {
                    setBatch(event.target.value);
                    setCheck(null);
                  }}
                >
                  <option value="">Mọi lô</option>
                  {batches.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
              <div className={ui.field}>
                <label htmlFor={amountId}>Số lượng cần</label>
                <input
                  id={amountId}
                  type="text"
                  inputMode="decimal"
                  className={ui.input}
                  value={amount}
                  autoComplete="off"
                  readOnly={busy}
                  onChange={(event) => setAmount(event.target.value)}
                />
              </div>
              <button type="submit" className={`${ui.btn} ${ui.primary}`} disabled={busy}>
                Xem còn đủ không
              </button>
            </form>
          ) : null}
        </>
      }
      result={
        found ? (
          <SupplierResult image={found.imageUrl} title={found.productName || `Mã ${found.reference}`}>
            {check ? (
              <>
                <p>
                  <span className={`${ui.badge} ${check.available ? ui.good : ui.warn}`}>
                    {check.available ? 'Đủ số lượng' : 'Không đủ số lượng'}
                  </span>
                </p>
                <dl>
                  <dt>Số lượng cần</dt>
                  <dd>{formatNumber(check.amount)}</dd>
                  <dt>Số lô</dt>
                  <dd>{check.batch || 'Mọi lô'}</dd>
                  <dt>Tra lúc</dt>
                  <dd>{formatVietnamTime(check.checkedAt)}</dd>
                </dl>
              </>
            ) : null}
            <h4>{batches.length > 0 ? `${batches.length} lô tại ARTE` : 'ARTE không có lô nào của mã này.'}</h4>
            <ul className={styles.lots}>
              {batches.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          </SupplierResult>
        ) : null
      }
    />
  );
}
