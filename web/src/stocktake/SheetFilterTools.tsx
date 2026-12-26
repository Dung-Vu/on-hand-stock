import { useId } from 'react';
import type { CompanyKey } from '@shared/catalog';
import type { DroppedItemNotice } from './save-queue';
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

const COMPANY_OPTIONS: ReadonlyArray<readonly [CompanyKey | '', string]> = [
  ['', 'Cả hai'],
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
  const searchId = useId();
  const filterSelectId = useId();

  const statusChips: ReadonlyArray<readonly [LineFilter, string]> = [
    ['all', 'Tất cả'],
    ['uncounted', `Chưa đếm ${counts.uncounted}`],
    ['different', `Lệch ${counts.different}`],
    ['matched', `Khớp ${counts.matched}`],
  ];

  return (
    <div className={styles.tools}>
      <label className="sr-only" htmlFor={searchId}>
        Tìm tên món
      </label>
      <input
        id={searchId}
        type="search"
        className={styles.searchInput}
        value={q}
        placeholder="Tìm tên món"
        onChange={(event) => onSearchChange(event.target.value)}
      />

      <label className="sr-only" htmlFor={filterSelectId}>
        Lọc trạng thái đếm
      </label>
      <select
        id={filterSelectId}
        className={styles.sel}
        value={filter}
        onChange={(event) => onFilterChange(event.target.value as LineFilter)}
      >
        <option value="all">Tất cả</option>
        <option value="uncounted">Chưa đếm ({counts.uncounted})</option>
        <option value="different">Lệch ({counts.different})</option>
        <option value="matched">Khớp ({counts.matched})</option>
      </select>

      {statusChips.map(([key, label]) => (
        <button
          key={key}
          type="button"
          className={`${styles.chip} ${styles.onlyDesktop}`}
          aria-pressed={filter === key}
          onClick={() => onFilterChange(key)}
        >
          {label}
        </button>
      ))}

      {counts.hasBothCompanies
        ? COMPANY_OPTIONS.map(([key, label]) => (
            <button
              key={key || 'both'}
              type="button"
              className={`${styles.chip} ${styles.onlyDesktop}`}
              aria-pressed={companyFilter === key}
              onClick={() => onCompanyFilterChange(key)}
            >
              {label}
            </button>
          ))
        : null}
    </div>
  );
}

export interface SheetExtrasProps {
  hasBothCompanies: boolean;
  companyFilter: CompanyKey | '';
  online: boolean;
  droppedNotices: readonly DroppedItemNotice[];
  noticeError: string;
  onCompanyFilterChange: (company: CompanyKey | '') => void;
  onDismissDropped: () => void;
}

export function SheetExtras({
  hasBothCompanies,
  companyFilter,
  online,
  droppedNotices,
  noticeError,
  onCompanyFilterChange,
  onDismissDropped,
}: SheetExtrasProps) {
  if (!hasBothCompanies && online && droppedNotices.length === 0 && !noticeError) {
    return null;
  }

  return (
    <div className={styles.headExtras} data-print="hide">
      <div className="wrap">
        {hasBothCompanies ? (
          <div className={styles.companyBar} role="group" aria-label="Lọc công ty">
            {COMPANY_OPTIONS.map(([key, label]) => (
              <button
                key={key || 'm-both'}
                type="button"
                className={styles.chip}
                aria-pressed={companyFilter === key}
                onClick={() => onCompanyFilterChange(key)}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}

        {!online ? (
          <div role="status" className={styles.noteBar}>
            <b>Mất mạng.</b> Cứ đếm tiếp, số được giữ trên máy này và tự gửi khi có mạng lại.
          </div>
        ) : null}

        {droppedNotices.length > 0 ? (
          <div role="alert" className={styles.droppedBar}>
            <div className={styles.droppedBody}>
              {droppedNotices.length === 1 ? (
                <p className={styles.droppedLine}>{droppedNotices[0]!.message}</p>
              ) : (
                <>
                  <p className={styles.droppedTitle}>
                    {droppedNotices.length} món chưa được lưu:
                  </p>
                  <ul className={styles.droppedList}>
                    {droppedNotices.map((item, idx) => (
                      <li key={`${item.productId}-${idx}`}>{item.message}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            <button type="button" className={styles.dismissBtn} onClick={onDismissDropped}>
              Đóng
            </button>
          </div>
        ) : null}

        {noticeError ? (
          <div role="alert" className={styles.errorBar}>
            {noticeError}
          </div>
        ) : null}
      </div>
    </div>
  );
}
