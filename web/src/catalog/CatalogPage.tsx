import { useMemo, useState } from 'react';
import type { CatalogResponse, StockStatus } from '@shared/catalog';
import { formatVietnamTime } from '../theme/tet/season';
import type { AppUrlState } from '../url-state';
import { CategoryRail } from './CategoryRail';
import { EmptyState } from './EmptyState';
import { FilterBar } from './FilterBar';
import { ItemDialog } from './ItemDialog';
import { StockTable } from './StockTable';
import { findOtherWarehouses, type CatalogSelection } from './select';
import styles from './CatalogPage.module.css';

export interface CatalogPageProps {
  urlState: AppUrlState;
  selection: CatalogSelection;
  catalog: CatalogResponse | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  isTet: boolean;
  onCategoryChange: (category: string) => void;
  onStatusChange: (status: StockStatus | '') => void;
  onDiscontinuedToggle: (next: boolean) => void;
  onSearchAllWarehouses: () => void;
  onClearFilters: () => void;
  onRefresh: () => void;
  onReload: () => void;
}

export function CatalogPage(props: CatalogPageProps) {
  const { urlState, selection, catalog, loading, refreshing, error, isTet } = props;
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const allItems = catalog?.items ?? [];
  const selectedItem = useMemo(
    () => (selectedKey ? allItems.find((item) => item.key === selectedKey) ?? null : null),
    [allItems, selectedKey]
  );
  const otherWarehouses = useMemo(
    () => (selectedItem ? findOtherWarehouses(allItems, selectedItem) : []),
    [allItems, selectedItem]
  );

  const fetchedTime = catalog ? formatVietnamTime(catalog.fetchedAt) : '';
  const updatedLabel = fetchedTime ? `Cập nhật ${fetchedTime}` : '';
  const companyName = urlState.company === 'bonario' ? 'Bonario' : 'Ordinaire';
  const warehouseLabel = urlState.warehouse || 'Tất cả kho';
  const hasRows = selection.visibleItems.length > 0;

  const handleExport = async () => {
    if (exporting || !hasRows) return;
    setExporting(true);
    try {
      const { exportCatalogExcel } = await import('../export/excel');
      await exportCatalogExcel(selection, urlState.company, urlState.warehouse);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className={`wrap ${styles.body}`}>
      <CategoryRail
        categories={selection.categories}
        total={selection.categoryTotal}
        activeCategory={urlState.category}
        onSelect={props.onCategoryChange}
      />

      <main id="main-content" className={styles.main} tabIndex={-1}>
        <div className="print-only">
          <h2>
            Tồn kho {companyName} — {warehouseLabel}
          </h2>
          {updatedLabel ? <p>{updatedLabel}</p> : null}
        </div>

        <FilterBar
          categories={selection.categories}
          activeCategory={urlState.category}
          statusCounts={selection.statusCounts}
          activeStatus={urlState.status}
          discontinuedCount={selection.discontinuedCount}
          discontinuedOnly={urlState.discontinued}
          updatedLabel={updatedLabel}
          refreshing={refreshing}
          exporting={exporting}
          hasRows={hasRows}
          onCategoryChange={props.onCategoryChange}
          onStatusChange={props.onStatusChange}
          onDiscontinuedToggle={props.onDiscontinuedToggle}
          onRefresh={props.onRefresh}
          onExport={handleExport}
          onPrint={() => window.print()}
        />

        {catalog?.stale ? (
          <div role="status" className={`${styles.notice} ${styles.stale}`} data-print="hide">
            <span>Odoo đang lỗi, đây là số lúc {fetchedTime || '--:--'}</span>
            <button type="button" className={styles.noticeBtn} onClick={props.onRefresh}>
              Thử lại
            </button>
          </div>
        ) : null}

        {error && catalog ? (
          <div role="alert" className={`${styles.notice} ${styles.errorBanner}`} data-print="hide">
            <span>{error}</span>
            <button type="button" className={styles.noticeBtn} onClick={props.onRefresh}>
              Thử lại
            </button>
          </div>
        ) : null}

        <div className={styles.sheet}>
          {loading && !catalog ? (
            <div className={styles.stateCard}>
              <progress className={styles.progress} aria-label="Đang tải tồn kho" />
              <h2>Đang tải dữ liệu tồn kho…</h2>
              <p>Chờ trong giây lát để lấy số mới nhất từ kho.</p>
            </div>
          ) : error && !catalog ? (
            <div className={styles.stateCard} role="alert">
              <h2>Không tải được tồn kho</h2>
              <p>{error}</p>
              <button type="button" className={styles.retryBtn} onClick={props.onReload}>
                Thử lại
              </button>
            </div>
          ) : hasRows ? (
            <StockTable
              groups={selection.groups}
              columns={selection.columns}
              warehouseLabel={warehouseLabel}
              onSelectItem={(item) => setSelectedKey(item.key)}
            />
          ) : (
            <EmptyState
              warehouse={urlState.warehouse}
              q={urlState.q}
              otherWarehouseMatches={selection.otherWarehouseMatches}
              isTet={isTet}
              onSearchAllWarehouses={props.onSearchAllWarehouses}
              onClearFilters={props.onClearFilters}
            />
          )}
        </div>

        {catalog ? (
          <div className={styles.mobileFooter} data-print="hide">
            <span>{updatedLabel}</span>
            <div className={styles.mobileActions}>
              <button
                type="button"
                className={styles.mobileLink}
                disabled={refreshing}
                onClick={props.onRefresh}
              >
                {refreshing ? 'Đang tải…' : 'Tải lại'}
              </button>
              <button
                type="button"
                className={styles.mobileLink}
                disabled={!hasRows || exporting}
                onClick={handleExport}
              >
                Xuất Excel
              </button>
              <button
                type="button"
                className={styles.mobileLink}
                disabled={!hasRows}
                onClick={() => window.print()}
              >
                In
              </button>
            </div>
          </div>
        ) : null}
      </main>

      <ItemDialog
        item={selectedItem}
        otherWarehouses={otherWarehouses}
        isTet={isTet}
        onSelectOther={(other) => setSelectedKey(other.key)}
        onClose={() => setSelectedKey(null)}
      />
    </div>
  );
}
