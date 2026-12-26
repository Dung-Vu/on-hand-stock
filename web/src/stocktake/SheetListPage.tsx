import { useCallback, useEffect, useMemo, useState, type SyntheticEvent } from 'react';
import type { SheetSummary } from '@shared/stocktake';
import ui from '../ui/ui.module.css';
import { createOrOpenSheet, fetchSheets } from './api';
import { formatWarehouseHeading, getRecentMonths } from './sheet-select';
import { SheetListTable } from './SheetListTable';
import styles from './SheetListPage.module.css';

export interface SheetListPageProps {
  warehouses: readonly string[];
  onOpenSheet: (sheetId: number) => void;
}

export function SheetListPage({ warehouses, onOpenSheet }: SheetListPageProps) {
  const monthOptions = useMemo(() => getRecentMonths(), []);
  const [sheets, setSheets] = useState<SheetSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [month, setMonth] = useState(() => monthOptions[0]?.value ?? '');
  const [warehouse, setWarehouse] = useState('');

  const warehouseOptions = useMemo(() => {
    const set = new Set<string>(warehouses);
    for (const s of sheets) set.add(s.warehouse);
    return [...set].sort(
      (a, b) => Number(a === 'Kho Vải') - Number(b === 'Kho Vải') || a.localeCompare(b, 'vi')
    );
  }, [warehouses, sheets]);

  useEffect(() => {
    if (!warehouse && warehouseOptions.length > 0) setWarehouse(warehouseOptions[0] ?? '');
  }, [warehouse, warehouseOptions]);

  const loadSheets = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setSheets(await fetchSheets());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không tải được danh sách phiếu kiểm kho.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSheets();
  }, [loadSheets]);

  const existing = useMemo(
    () => sheets.find((s) => s.month === month && s.warehouse === warehouse) ?? null,
    [sheets, month, warehouse]
  );

  const handleSubmit = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (!month || !warehouse) return;
    if (existing) {
      onOpenSheet(existing.id);
      return;
    }
    setCreating(true);
    setError('');
    try {
      const sheet = await createOrOpenSheet(month, warehouse);
      onOpenSheet(sheet.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không lập được phiếu kiểm kho.');
    } finally {
      setCreating(false);
    }
  };

  const action = creating ? 'Đang mở…' : existing ? 'Mở phiếu' : 'Lập phiếu';
  const isEmpty = !loading && !error && sheets.length === 0;
  const monthLabel = monthOptions.find((option) => option.value === month)?.label.toLowerCase();

  return (
    <main id="main-content" className={`wrap ${ui.page}`} tabIndex={-1}>
      <div className={styles.head}>
        <h2 className={ui.heading}>Phiếu kiểm kho</h2>
        <form className={styles.create} onSubmit={handleSubmit}>
          <select
            className={ui.input}
            aria-label="Tháng"
            value={month}
            disabled={creating}
            onChange={(event) => setMonth(event.target.value)}
          >
            {monthOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            className={ui.input}
            aria-label="Kho"
            value={warehouse}
            disabled={creating || warehouseOptions.length === 0}
            onChange={(event) => setWarehouse(event.target.value)}
          >
            {warehouseOptions.length === 0 ? <option value="">Đang tải kho…</option> : null}
            {warehouseOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          {isEmpty ? null : (
            <button
              type="submit"
              className={`${ui.btn} ${ui.primary}`}
              disabled={creating || !month || !warehouse}
            >
              {action}
            </button>
          )}
        </form>
      </div>

      {error && sheets.length > 0 ? (
        <p role="alert" className={`${ui.alert} ${styles.alert}`}>
          {error}
        </p>
      ) : null}

      <section className={`${ui.card} ${styles.list}`}>
        {sheets.length > 0 ? (
          <SheetListTable sheets={sheets} onOpenSheet={onOpenSheet} />
        ) : loading ? (
          <div className={ui.state} role="status">
            <p>Đang tải phiếu kiểm kho…</p>
          </div>
        ) : error ? (
          <div className={ui.state} role="alert">
            <p>{error}</p>
            <button
              type="button"
              className={`${ui.btn} ${ui.primary}`}
              onClick={() => void loadSheets()}
            >
              Thử lại
            </button>
          </div>
        ) : (
          <div className={ui.state}>
            <p>
              Chưa có phiếu nào. Bắt đầu với {formatWarehouseHeading(warehouse)}, {monthLabel}?
            </p>
            <button
              type="button"
              className={`${ui.btn} ${ui.primary}`}
              disabled={creating || !warehouse}
              onClick={handleSubmit}
            >
              {action}
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
