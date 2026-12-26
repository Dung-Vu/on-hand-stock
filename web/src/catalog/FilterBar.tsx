import type { StockStatus } from '@shared/catalog';
import type { AppUrlState } from '../url-state';
import { StatusIcon } from './StatusIcon';
import type { CatalogSelection } from './select';
import styles from './FilterBar.module.css';

const DISCONTINUED = 'ngung';

export type FilterPatch = Partial<
  Pick<AppUrlState, 'warehouse' | 'category' | 'status' | 'discontinued' | 'q'>
>;

export interface FilterBarProps {
  selection: CatalogSelection;
  category: string;
  status: StockStatus | '';
  discontinued: boolean;
  updatedAt: string;
  refreshing: boolean;
  onChange: (patch: FilterPatch) => void;
  onRefresh: () => void;
}

export function FilterBar({
  selection,
  category,
  status,
  discontinued,
  updatedAt,
  refreshing,
  onChange,
  onRefresh,
}: FilterBarProps) {
  const { categories, statusCounts, statusTotal, discontinuedCount } = selection;
  const hasDiscontinued = discontinuedCount > 0 || discontinued;

  return (
    <div className={styles.bar} data-print="hide">
      <select
        className={styles.categorySelect}
        aria-label="Nhóm hàng"
        value={category}
        onChange={(event) => onChange({ category: event.target.value })}
      >
        <option value="">Mọi nhóm hàng</option>
        {categories.map(({ name, label, count }) => (
          <option key={name} value={name}>
            {label} ({count})
          </option>
        ))}
      </select>

      <select
        className={styles.statusSelect}
        aria-label="Tình trạng"
        value={discontinued ? DISCONTINUED : status}
        onChange={(event) => {
          const { value } = event.target;
          onChange(
            value === DISCONTINUED
              ? { status: '', discontinued: true }
              : { status: value as StockStatus | '', discontinued: false }
          );
        }}
      >
        <option value="">Mọi tình trạng</option>
        {statusCounts.map((option) => (
          <option key={option.status} value={option.status}>
            {option.label} ({option.count})
          </option>
        ))}
        {hasDiscontinued ? (
          <option value={DISCONTINUED}>Ngưng sản xuất ({discontinuedCount})</option>
        ) : null}
      </select>

      <div className={styles.chips} role="group" aria-label="Tình trạng">
        <button
          type="button"
          aria-pressed={status === '' && !discontinued}
          onClick={() => onChange({ status: '', discontinued: false })}
        >
          Tất cả<span>{statusTotal}</span>
        </button>
        {statusCounts.map((option) => (
          <button
            key={option.status}
            type="button"
            aria-pressed={status === option.status}
            onClick={() => onChange({ status: status === option.status ? '' : option.status })}
          >
            <StatusIcon status={option.status} className={styles[option.status]} />
            {option.label}
            <span>{option.count}</span>
          </button>
        ))}
        {hasDiscontinued ? (
          <button
            type="button"
            aria-pressed={discontinued}
            onClick={() => onChange({ discontinued: !discontinued })}
          >
            Ngưng sản xuất<span>{discontinuedCount}</span>
          </button>
        ) : null}
      </div>

      <Freshness
        className={styles.freshness}
        updatedAt={updatedAt}
        refreshing={refreshing}
        onRefresh={onRefresh}
      />
    </div>
  );
}

export interface FreshnessProps {
  className?: string | undefined;
  updatedAt: string;
  refreshing: boolean;
  onRefresh: () => void;
}

export function Freshness({ className, updatedAt, refreshing, onRefresh }: FreshnessProps) {
  return (
    <div className={className} data-print="hide">
      <span>Cập nhật {updatedAt}</span>
      <button type="button" disabled={refreshing} aria-busy={refreshing} onClick={onRefresh}>
        {refreshing ? 'Đang tải…' : 'Tải lại'}
      </button>
    </div>
  );
}
