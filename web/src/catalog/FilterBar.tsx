import { useId } from 'react';
import type { StockStatus } from '@shared/catalog';
import type { CategoryOption, StatusOption } from './select';
import styles from './FilterBar.module.css';

export interface FilterBarProps {
  categories: readonly CategoryOption[];
  activeCategory: string;
  statusCounts: readonly StatusOption[];
  activeStatus: StockStatus | '';
  discontinuedCount: number;
  discontinuedOnly: boolean;
  updatedLabel: string;
  refreshing: boolean;
  exporting: boolean;
  hasRows: boolean;
  onCategoryChange: (category: string) => void;
  onStatusChange: (status: StockStatus | '') => void;
  onDiscontinuedToggle: (next: boolean) => void;
  onRefresh: () => void;
  onExport: () => void;
  onPrint: () => void;
}

const DISCONTINUED_OPTION = '__discontinued__';

export function FilterBar({
  categories,
  activeCategory,
  statusCounts,
  activeStatus,
  discontinuedCount,
  discontinuedOnly,
  updatedLabel,
  refreshing,
  exporting,
  hasRows,
  onCategoryChange,
  onStatusChange,
  onDiscontinuedToggle,
  onRefresh,
  onExport,
  onPrint,
}: FilterBarProps) {
  const catSelectId = useId();
  const statusSelectId = useId();
  const showDiscontinuedChip = discontinuedCount > 0 || discontinuedOnly;

  const mobileStatusValue = discontinuedOnly ? DISCONTINUED_OPTION : activeStatus;

  const handleMobileStatusChange = (value: string) => {
    if (value === DISCONTINUED_OPTION) {
      onStatusChange('');
      onDiscontinuedToggle(true);
    } else {
      onDiscontinuedToggle(false);
      onStatusChange(value as StockStatus | '');
    }
  };

  return (
    <div className={styles.bar} data-print="hide">
      <label className="sr-only" htmlFor={catSelectId}>
        Lọc theo nhóm hàng
      </label>
      <select
        id={catSelectId}
        className={styles.select}
        value={activeCategory}
        onChange={(event) => onCategoryChange(event.target.value)}
      >
        <option value="">Tất cả nhóm hàng</option>
        {categories.map((cat) => (
          <option key={cat.name} value={cat.name}>
            {cat.label} ({cat.count})
          </option>
        ))}
      </select>

      <label className="sr-only" htmlFor={statusSelectId}>
        Lọc theo tình trạng
      </label>
      <select
        id={statusSelectId}
        className={styles.select}
        value={mobileStatusValue}
        onChange={(event) => handleMobileStatusChange(event.target.value)}
      >
        <option value="">Mọi tình trạng</option>
        {statusCounts.map((st) => (
          <option key={st.status} value={st.status}>
            {st.label} ({st.count})
          </option>
        ))}
        {showDiscontinuedChip ? (
          <option value={DISCONTINUED_OPTION}>Ngưng sản xuất ({discontinuedCount})</option>
        ) : null}
      </select>

      <button
        type="button"
        className={`${styles.chip} ${styles.desktopOnly}`}
        aria-pressed={activeStatus === '' && !discontinuedOnly}
        onClick={() => {
          onStatusChange('');
          onDiscontinuedToggle(false);
        }}
      >
        Tất cả
      </button>

      {statusCounts.map((st) => (
        <button
          key={st.status}
          type="button"
          className={`${styles.chip} ${styles.desktopOnly}`}
          aria-pressed={activeStatus === st.status}
          onClick={() => onStatusChange(activeStatus === st.status ? '' : st.status)}
        >
          {st.label} {st.count}
        </button>
      ))}

      {showDiscontinuedChip ? (
        <button
          type="button"
          className={`${styles.chip} ${styles.desktopOnly}`}
          aria-pressed={discontinuedOnly}
          onClick={() => onDiscontinuedToggle(!discontinuedOnly)}
        >
          Ngưng sản xuất{discontinuedCount > 0 ? ` ${discontinuedCount}` : ''}
        </button>
      ) : null}

      <span className={`${styles.spacer} ${styles.desktopOnly}`} />

      {updatedLabel ? (
        <span className={`${styles.time} ${styles.desktopOnly}`}>{updatedLabel}</span>
      ) : null}

      <button
        type="button"
        className={`${styles.link} ${styles.desktopOnly}`}
        disabled={refreshing}
        aria-busy={refreshing}
        onClick={onRefresh}
      >
        {refreshing ? 'Đang tải…' : 'Tải lại'}
      </button>
      <button
        type="button"
        className={`${styles.link} ${styles.desktopOnly}`}
        disabled={!hasRows || exporting}
        aria-busy={exporting}
        onClick={onExport}
      >
        {exporting ? 'Đang xuất…' : 'Xuất Excel'}
      </button>
      <button
        type="button"
        className={`${styles.link} ${styles.desktopOnly}`}
        disabled={!hasRows}
        onClick={onPrint}
      >
        In
      </button>
    </div>
  );
}
