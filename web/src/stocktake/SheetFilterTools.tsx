import type { CompanyKey } from '@shared/catalog';
import ui from '../ui/ui.module.css';
import type { LineFilter, SheetCounts } from './sheet-select';
import styles from './SheetPage.module.css';

export interface SheetFilterToolsProps {
  counts: SheetCounts;
  q: string;
  filter: LineFilter;
  companyFilter: CompanyKey | '';
  onSearchChange: (q: string) => void;
  onFilterChange: (filter: LineFilter) => void;
  onCompanyFilterChange: (company: CompanyKey | '') => void;
}

const COMPANIES: ReadonlyArray<readonly [CompanyKey | '', string]> = [
  ['', '2 công ty'],
  ['bonario', 'Bonario'],
  ['ordinaire', 'Ordinaire'],
];

export function SheetFilterTools({
  counts,
  q,
  filter,
  companyFilter,
  onSearchChange,
  onFilterChange,
  onCompanyFilterChange,
}: SheetFilterToolsProps) {
  const filters: ReadonlyArray<readonly [LineFilter, string, number]> = [
    ['all', 'Tất cả', counts.total],
    ['uncounted', 'Chưa đếm', counts.uncounted],
    ['different', 'Lệch', counts.different],
    ['matched', 'Khớp', counts.matched],
  ];

  return (
    <div className={styles.tools}>
      <input
        type="search"
        className={`${ui.input} ${styles.search}`}
        aria-label="Tìm tên món"
        value={q}
        placeholder="Tìm món"
        autoComplete="off"
        onChange={(event) => onSearchChange(event.target.value)}
      />

      <select
        className={`${ui.input} ${styles.filterSelect}`}
        aria-label="Lọc món"
        value={filter}
        onChange={(event) => onFilterChange(event.target.value as LineFilter)}
      >
        {filters.map(([key, label, count]) => (
          <option key={key} value={key}>
            {key === filter ? label : `${label} (${count})`}
          </option>
        ))}
      </select>

      <div className={styles.chips} role="group" aria-label="Lọc món">
        {filters.map(([key, label, count]) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => onFilterChange(key)}
          >
            {label}
            <span>{count}</span>
          </button>
        ))}
      </div>

      {counts.hasBothCompanies ? (
        <select
          className={`${ui.input} ${styles.company}`}
          aria-label="Công ty"
          value={companyFilter}
          onChange={(event) => onCompanyFilterChange(event.target.value as CompanyKey | '')}
        >
          {COMPANIES.map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      ) : null}
    </div>
  );
}
