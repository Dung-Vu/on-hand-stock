import { useId, useState } from 'react';
import { fetchGimmerstaStock, isInputError, type GimmerstaStockData } from '../api/client';
import ui from '../ui/ui.module.css';
import { SupplierLayout, SupplierResult, type SupplierFailure } from './SupplierLayout';
import styles from './SupplierPage.module.css';

const ALLOWED_IMAGE_PREFIX = 'https://res.cloudinary.com/gimmersta-wallpaper/';

function formatProductionStatus(raw: string | undefined): string {
  const trimmed = raw?.trim();
  if (!trimmed) return 'Theo yêu cầu';
  if (/^Produced on demand in 2-3 days$/i.test(trimmed)) return 'Theo yêu cầu, 2 đến 3 ngày';
  return trimmed;
}

export function SandbergPage() {
  const inputId = useId();
  const [product, setProduct] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<GimmerstaStockData | null>(null);
  const [failure, setFailure] = useState<SupplierFailure | null>(null);

  const search = async (code: string) => {
    setLoading(true);
    setFailure(null);
    setResult(null);
    try {
      setResult(await fetchGimmerstaStock(code));
    } catch (err: unknown) {
      setFailure({
        message: err instanceof Error ? err.message : 'Chưa tra được Sandberg lúc này.',
        retry: isInputError(err) ? null : () => void search(code),
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    const code = product.trim();
    if (code) void search(code);
    else setFailure({ message: 'Nhập mã hoặc đường dẫn sản phẩm trước đã.', retry: null });
  };

  return (
    <SupplierLayout
      title="Tra tồn Sandberg và Rebel Walls"
      hint="Nhập mã để xem số cuộn còn trong từng lô."
      loadingText={loading ? 'Đang hỏi Sandberg, chờ một chút.' : ''}
      failure={failure}
      form={
        <form onSubmit={handleSubmit}>
          <div className={ui.field}>
            <label htmlFor={inputId}>Mã hoặc đường dẫn sản phẩm</label>
            <div className={styles.inline}>
              <input
                id={inputId}
                type="text"
                className={ui.input}
                value={product}
                placeholder="Ví dụ 805-21"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="search"
                readOnly={loading}
                onChange={(event) => setProduct(event.target.value)}
              />
              <button type="submit" className={`${ui.btn} ${ui.primary}`} disabled={loading}>
                Tra tồn
              </button>
            </div>
          </div>
        </form>
      }
      result={result ? <SandbergResult data={result} /> : null}
    />
  );
}

function SandbergResult({ data }: { data: GimmerstaStockData }) {
  const inStock = data.status === 'in_stock';
  const image = data.imageUrl?.startsWith(ALLOWED_IMAGE_PREFIX) ? data.imageUrl : undefined;
  const batches = data.batches ?? [];

  return (
    <SupplierResult image={image} title={data.name}>
      <p>
        <span className={`${ui.badge} ${inStock ? ui.good : ui.info}`}>
          {inStock ? 'Có sẵn' : 'Làm theo yêu cầu'}
        </span>
      </p>
      <dl>
        <dt>Mã</dt>
        <dd>{data.article}</dd>
        {data.collection ? (
          <>
            <dt>Bộ sưu tập</dt>
            <dd>{data.collection}</dd>
          </>
        ) : null}
        {inStock ? (
          <>
            <dt>Nhiều nhất trong một lô</dt>
            <dd>{data.rolls} cuộn</dd>
          </>
        ) : (
          <>
            <dt>Sản xuất</dt>
            <dd>{formatProductionStatus(data.productionMessage)}</dd>
          </>
        )}
      </dl>

      {batches.length > 0 ? (
        <>
          <h4>Từng lô</h4>
          <dl>
            {batches.map((item) => (
              <div key={item.batch}>
                <dt>Lô {item.batch}</dt>
                <dd>{item.rolls === null ? 'Chưa rõ' : `${item.rolls} cuộn`}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}

      {/^https?:\/\//.test(data.productUrl) ? (
        <a className={ui.btn} href={data.productUrl} target="_blank" rel="noopener noreferrer">
          Mở trang sản phẩm
        </a>
      ) : null}
    </SupplierResult>
  );
}
