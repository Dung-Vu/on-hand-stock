import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { CompanyKey } from '@shared/catalog';
import type { User } from '@shared/stocktake';
import ui from '../ui/ui.module.css';
import { mergePendingLines } from './pending';
import { SheetConfirmDialog, type ConfirmDialogMode } from './SheetConfirmDialog';
import { SheetActions, type SheetActionsProps } from './SheetActions';
import { SheetHeader } from './SheetHeader';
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
  onBack: () => void;
}

export function SheetPage({ sheetId, user, onBack }: SheetPageProps) {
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
  const actions: SheetActionsProps = {
    locked,
    isAdmin: user.role === 'admin',
    lockBlocked: pendingCount > 0,
    busy: sync.busyAction,
    exporting,
    hasLines: sheet.lines.length > 0,
    onRequestLock: () => setDialogMode('lock'),
    onUnlock: () => void sync.runUnlock(),
    onRequestDelete: () => setDialogMode('delete'),
    onExport: () => void handleExport(),
    onPrint: () => window.print(),
  };

  return (
    <main id="main-content" className={styles.sheetPage} tabIndex={-1}>
      <SheetHeader
        sheet={sheet}
        counts={counts}
        q={q}
        filter={filter}
        companyFilter={companyFilter}
        pendingCount={pendingCount}
        online={sync.online}
        noticeError={sync.noticeError}
        droppedNotices={sync.droppedNotices}
        actions={actions}
        onBack={onBack}
        onSearchChange={setQ}
        onFilterChange={(next) => {
          setFilter(next);
          setStickyIds(new Set());
        }}
        onCompanyFilterChange={setCompanyFilter}
        onRetryPending={() => void sync.flushPending()}
        onDismissDropped={sync.dismissDroppedNotices}
      />

      <div className="wrap">
        <SheetPrintHeader sheet={sheet} counts={counts} printed={flatOrder.length} />

        <div className={`${ui.card} ${styles.list}`}>
          {isDoneEmpty ? (
            <div className={ui.state}>
              <p>Đã đếm đủ {counts.total} món.</p>
              {locked ? null : (
                <button
                  type="button"
                  className={`${ui.btn} ${ui.primary}`}
                  disabled={actions.lockBlocked || actions.busy}
                  onClick={actions.onRequestLock}
                >
                  Chốt phiếu
                </button>
              )}
            </div>
          ) : flatOrder.length === 0 ? (
            <div className={ui.state}>
              <p>
                {q.trim() ? `Không thấy món nào khớp “${q.trim()}”.` : 'Không có món nào hợp với bộ lọc.'}
              </p>
              <button
                type="button"
                className={`${ui.btn} ${ui.primary}`}
                onClick={() => {
                  setQ('');
                  setFilter('all');
                  setCompanyFilter('');
                }}
              >
                Xem tất cả
              </button>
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

        <div className={styles.footActions} data-print="hide">
          {locked ? null : (
            <p>
              {pendingCount > 0
                ? `Còn ${pendingCount} món chưa lưu nên chưa chốt được.`
                : counts.uncounted > 0
                  ? `Còn ${counts.uncounted} món chưa đếm.`
                  : `Đã đếm đủ ${counts.total} món.`}
            </p>
          )}
          <SheetActions {...actions} />
        </div>

        <SheetPrintSignatures />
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
