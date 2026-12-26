import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { CompanyKey } from '@shared/catalog';
import type { User } from '@shared/stocktake';
import { BanhChung } from '../theme/banh-chung';
import { mergePendingLines } from './pending';
import { SheetConfirmDialog, type ConfirmDialogMode } from './SheetConfirmDialog';
import { SheetHeader } from './SheetHeader';
import { SheetMobileFooter } from './SheetMobileFooter';
import { SheetLoadState, SheetPrintHeader, SheetPrintSignatures } from './SheetPrintBlock';
import { SheetTable } from './SheetTable';
import {
  computeSheetCounts,
  groupSheetLines,
  selectSheetLines,
  type LineFilter,
} from './sheet-select';
import { useSheetSync } from './useSheetSync';
import styles from './SheetPage.module.css';

export interface SheetPageProps {
  sheetId: number;
  user: User;
  isTet: boolean;
  onBack: () => void;
}

export function SheetPage({ sheetId, user, isTet, onBack }: SheetPageProps) {
  const sync = useSheetSync(sheetId, user, onBack);
  const [q, setQ] = useState('');
  const deferredQ = useDeferredValue(q);
  const [filter, setFilter] = useState<LineFilter>('all');
  const [companyFilter, setCompanyFilter] = useState<CompanyKey | ''>('');
  const [stickyIds, setStickyIds] = useState<Set<number>>(() => new Set());
  const [dialogMode, setDialogMode] = useState<ConfirmDialogMode>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => setStickyIds(new Set()), [sheetId]);

  const mergedLines = useMemo(
    () => (sync.sheet ? mergePendingLines(sync.sheet.lines, sync.pending, user.username) : []),
    [sync.sheet, sync.pending, user.username]
  );
  const counts = useMemo(() => computeSheetCounts(mergedLines), [mergedLines]);
  const visibleLines = useMemo(
    () => selectSheetLines(mergedLines, { q: deferredQ, filter, company: companyFilter, stickyIds }),
    [mergedLines, deferredQ, filter, companyFilter, stickyIds]
  );
  const groups = useMemo(() => groupSheetLines(visibleLines), [visibleLines]);
  const flatOrder = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  if (!sync.sheet) {
    return (
      <SheetLoadState
        loading={sync.loading}
        error={sync.loadError}
        onRetry={() => void sync.loadSheet(false)}
        onBack={onBack}
      />
    );
  }

  const sheet = sync.sheet;
  const locked = sheet.status === 'locked';
  const pendingCount = Object.keys(sync.pending).length;

  const handleSaveCount = (productId: number, countedQty: number | null) => {
    if (filter === 'uncounted' && countedQty !== null) {
      setStickyIds((prev) => new Set(prev).add(productId));
    }
    void sync.saveLinePatch(productId, { countedQty });
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const { exportStocktakeExcel } = await import('./excel');
      await exportStocktakeExcel(sheet, mergedLines);
    } finally {
      setExporting(false);
    }
  };

  const handleConfirm = async () => {
    if (dialogMode === 'lock') await sync.runLock();
    else if (dialogMode === 'delete') await sync.runDelete();
    setDialogMode(null);
  };

  const isDoneEmpty = filter === 'uncounted' && flatOrder.length === 0 && counts.total > 0 && !q.trim();

  return (
    <main id="main-content" tabIndex={-1}>
      <SheetHeader
        sheet={sheet}
        user={user}
        counts={counts}
        isTet={isTet}
        q={q}
        filter={filter}
        companyFilter={companyFilter}
        pendingCount={pendingCount}
        online={sync.online}
        busyAction={sync.busyAction}
        exporting={exporting}
        noticeError={sync.noticeError}
        droppedNotices={sync.droppedNotices}
        onBack={onBack}
        onSearchChange={setQ}
        onFilterChange={(next) => {
          setFilter(next);
          setStickyIds(new Set());
        }}
        onCompanyFilterChange={setCompanyFilter}
        onRetryPending={() => void sync.flushPending()}
        onDismissDropped={sync.dismissDroppedNotices}
        onRequestLock={() => setDialogMode('lock')}
        onUnlock={() => void sync.runUnlock()}
        onRequestDelete={() => setDialogMode('delete')}
        onExport={() => void handleExport()}
        onPrint={() => window.print()}
      />

      <div className="wrap">
        <div className={styles.kk}>
          <SheetPrintHeader sheet={sheet} counts={counts} />

          <div className={styles.sheet}>
            {isDoneEmpty ? (
              <div className={styles.stateBox}>
                {isTet ? <BanhChung /> : null}
                <h3>Đã đếm đủ {counts.total} món</h3>
                <p>Không còn sản phẩm nào chưa đếm trong phiếu này.</p>
                {!locked ? (
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.primaryBtn}`}
                    disabled={pendingCount > 0 || sync.busyAction}
                    onClick={() => setDialogMode('lock')}
                  >
                    Chốt phiếu
                  </button>
                ) : null}
              </div>
            ) : flatOrder.length === 0 ? (
              <div className={styles.stateBox}>
                <h3>Không có sản phẩm phù hợp</h3>
                <p>Thử đổi bộ lọc hoặc xoá từ khoá tìm kiếm.</p>
              </div>
            ) : (
              <SheetTable
                warehouse={sheet.warehouse}
                groups={groups}
                flatOrder={flatOrder}
                locked={locked}
                pending={sync.pending}
                onSaveCount={handleSaveCount}
                onSaveNote={(id, note) => void sync.saveLinePatch(id, { note })}
                onFocusChange={sync.setEditingProductId}
              />
            )}
          </div>

          <SheetMobileFooter
            locked={locked}
            user={user}
            counts={counts}
            pendingCount={pendingCount}
            busyAction={sync.busyAction}
            exporting={exporting}
            hasLines={sheet.lines.length > 0}
            onRequestLock={() => setDialogMode('lock')}
            onUnlock={() => void sync.runUnlock()}
            onRequestDelete={() => setDialogMode('delete')}
            onExport={() => void handleExport()}
            onPrint={() => window.print()}
          />

          <SheetPrintSignatures />
        </div>
      </div>

      <SheetConfirmDialog
        mode={dialogMode}
        warehouse={sheet.warehouse}
        month={sheet.month}
        total={counts.total}
        uncounted={counts.uncounted}
        busy={sync.busyAction}
        onConfirm={() => void handleConfirm()}
        onClose={() => setDialogMode(null)}
      />
    </main>
  );
}
