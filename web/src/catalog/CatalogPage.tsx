import { Suspense, lazy, useCallback, useMemo, useState } from 'react';
import type { CatalogResponse, StockItem } from '@shared/catalog';
import { formatVietnamTime } from '../theme/tet/season';
import type { AppUrlState } from '../url-state';
import { CategoryRail } from './CategoryRail';
import { EmptyState } from './EmptyState';
import { FilterBar, Freshness, type FilterPatch } from './FilterBar';
import { ItemDialog } from './ItemDialog';
import { CatalogError, CatalogLoading } from './StateViews';
import { StockTable } from './StockTable';
import {
  STATUS_LABELS,
  findOtherWarehouses,
  formatCategoryLabel,
  type CatalogSelection,
} from './select';
import styles from './CatalogPage.module.css';

// Cảnh trang trí nặng nhất trang: gói riêng, chỉ tải khi số liệu đã hiện.
const FamilyScene = lazy(() =>
  import('../theme/tet/family/FamilyScene').then((mod) => ({ default: mod.FamilyScene }))
);

const NO_ITEMS: readonly StockItem[] = [];

export interface CatalogPageProps {
  urlState: AppUrlState;
  selection: CatalogSelection;
  searchTokens: readonly string[];
  catalog: CatalogResponse | null;
  refreshing: boolean;
  error: string | null;
  isTet: boolean;
  onFilterChange: (patch: FilterPatch) => void;
  onRefresh: () => void;
  onReload: () => void;
}

/** Bộ lọc đang chọn mà không còn món nào vẫn phải có mặt trong danh sách để thấy và bỏ chọn được. */
function keepActiveOptions(selection: CatalogSelection, urlState: AppUrlState): CatalogSelection {
  const { category, status } = urlState;
  const { categories, statusCounts } = selection;
  return {
    ...selection,
    categories:
      !category || categories.some((option) => option.name === category)
        ? categories
        : [...categories, { name: category, label: formatCategoryLabel(category), count: 0 }],
    statusCounts:
      !status || statusCounts.some((option) => option.status === status)
        ? statusCounts
        : [...statusCounts, { status, label: STATUS_LABELS[status], count: 0 }],
  };
}

export function CatalogPage({
  urlState,
  selection: rawSelection,
  searchTokens,
  catalog,
  refreshing,
  error,
  isTet,
  onFilterChange,
  onRefresh,
  onReload,
}: CatalogPageProps) {
  const { company, warehouse, category, status, discontinued, q } = urlState;
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const openItem = useCallback((item: StockItem) => setSelectedKey(item.key), []);

  const allItems = catalog?.items ?? NO_ITEMS;
  const selectedItem = useMemo(
    () => (selectedKey ? (allItems.find((item) => item.key === selectedKey) ?? null) : null),
    [allItems, selectedKey]
  );
  const otherWarehouses = useMemo(
    () => (selectedItem ? findOtherWarehouses(allItems, selectedItem) : []),
    [allItems, selectedItem]
  );

  const selection = keepActiveOptions(rawSelection, urlState);
  const { visibleItems, columns } = rawSelection;

  // Kho chưa món nào có số lô thì cột chỉ toàn ô trống, nên không dựng.
  const hasLots = useMemo(
    () =>
      columns.lot &&
      allItems.some(
        (item) => item.company === company && item.warehouse === warehouse && item.lots.length > 0
      ),
    [allItems, columns.lot, company, warehouse]
  );
  const shownColumns = useMemo(() => ({ ...columns, lot: hasLots }), [columns, hasLots]);

  const hasRows = visibleItems.length > 0;
  const updatedAt = catalog ? formatVietnamTime(catalog.fetchedAt) : '';

  return (
    <div className={`wrap ${styles.body}`}>
      {catalog || !error ? (
        <CategoryRail
          categories={catalog ? selection.categories : null}
          total={selection.categoryTotal}
          activeCategory={category}
          onSelect={(next) => onFilterChange({ category: next })}
        />
      ) : null}

      <main id="main-content" className={styles.card} tabIndex={-1}>
        <h2 className="sr-only">Tồn kho</h2>

        {catalog ? (
          <FilterBar
            selection={selection}
            category={category}
            status={status}
            discontinued={discontinued}
            updatedAt={updatedAt}
            refreshing={refreshing}
            onChange={onFilterChange}
            onRefresh={onRefresh}
          />
        ) : error ? null : (
          <div className={styles.barSpace} />
        )}

        {catalog && (error || catalog.stale) ? (
          <div role="alert" className={styles.oldNumbers}>
            <span>
              Chưa lấy được số mới. Đang xem số lúc <b>{updatedAt}</b>.
            </span>
            <button type="button" disabled={refreshing} onClick={onRefresh}>
              {refreshing ? 'Đang tải…' : 'Thử lại'}
            </button>
          </div>
        ) : null}

        {!catalog ? (
          error ? (
            <CatalogError message={error} onRetry={onReload} />
          ) : (
            <CatalogLoading />
          )
        ) : hasRows ? (
          <StockTable
            groups={rawSelection.groups}
            columns={shownColumns}
            label={`Tồn kho ${warehouse || 'tất cả kho'}`}
            searchTokens={searchTokens}
            onSelectItem={openItem}
          />
        ) : (
          <EmptyState
            warehouse={warehouse}
            q={q}
            otherWarehouseMatches={selection.otherWarehouseMatches}
            onSearchAllWarehouses={() =>
              onFilterChange({ warehouse: '', category: '', status: '' })
            }
            onClearFilters={() =>
              onFilterChange({ q: '', category: '', status: '', discontinued: false })
            }
          />
        )}

        {catalog ? (
          <Freshness
            className={styles.mobileFreshness}
            updatedAt={updatedAt}
            refreshing={refreshing}
            onRefresh={onRefresh}
          />
        ) : null}
      </main>

      {isTet && catalog ? (
        <Suspense>
          <FamilyScene />
        </Suspense>
      ) : null}

      <ItemDialog
        item={selectedItem}
        otherWarehouses={otherWarehouses}
        onSelectOther={openItem}
        onClose={() => setSelectedKey(null)}
      />
    </div>
  );
}
