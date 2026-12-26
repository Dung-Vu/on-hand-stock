import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import type { SheetSummary } from '@shared/stocktake';
import { createOrOpenSheet, fetchSheets } from './api';
import { getRecentMonths } from './sheet-select';
import { SheetListTable } from './SheetListTable';
import styles from './SheetListPage.module.css';

export interface SheetListPageProps {
  warehouses: readonly string[];
  onOpenSheet: (sheetId: number) => void;
}

export function SheetListPage({ warehouses, onOpenSheet }: SheetListPageProps) {
  const monthId = useId();
  const whId = useId();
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

  const handleSubmit = async (event: React.FormEvent) => {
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

  return (
    <main id="main-content" className={`wrap ${styles.page}`} tabIndex={-1}>
      <div className={styles.headRow}>
        <div>
          <h2 className={styles.heading}>Phiếu kiểm kho</h2>
          <p className={styles.lead}>Mỗi kho một phiếu mỗi tháng.</p>
        </div>
      </div>

      <section className={styles.card}>
        <form className={styles.createRow} onSubmit={handleSubmit}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor={monthId}>
              Tháng
            </label>
            <select
              id={monthId}
              className={styles.control}
              value={month}
              disabled={creating}
              onChange={(event) => setMonth(event.target.value)}
            >
              {monthOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor={whId}>
              Kho
            </label>
            <select
              id={whId}
              className={styles.control}
              value={warehouse}
              disabled={creating || warehouseOptions.length === 0}
              onChange={(event) => setWarehouse(event.target.value)}
            >
              {warehouseOptions.length === 0 ? (
                <option value="">Đang tải danh sách kho…</option>
              ) : (
                warehouseOptions.map((wh) => (
                  <option key={wh} value={wh}>
                    {wh}
                  </option>
                ))
              )}
            </select>
          </div>
          <button
            type="submit"
            className={styles.primaryBtn}
            disabled={creating || !month || !warehouse}
          >
            {creating ? 'Đang mở…' : existing ? 'Mở phiếu' : 'Lập phiếu'}
          </button>
        </form>
        {error && sheets.length > 0 ? (
          <div role="alert" className={styles.alert}>
            {error}
          </div>
        ) : null}
      </section>

      <section className={styles.sheet}>
        {loading && sheets.length === 0 ? (
          <div className={styles.stateBox}>
            <p>Đang tải danh sách phiếu kiểm kho…</p>
          </div>
        ) : error && sheets.length === 0 ? (
          <div className={styles.stateBox} role="alert">
            <h3>Không tải được danh sách phiếu</h3>
            <p>{error}</p>
            <button type="button" className={styles.primaryBtn} onClick={() => void loadSheets()}>
              Thử lại
            </button>
          </div>
        ) : sheets.length === 0 ? (
          <div className={styles.stateBox}>
            <h3>Chưa có phiếu kiểm kho nào</h3>
            <p>Chọn tháng và kho phía trên rồi bấm “Lập phiếu” để bắt đầu đếm.</p>
          </div>
        ) : (
          <SheetListTable sheets={sheets} onOpenSheet={onOpenSheet} />
        )}
      </section>
    </main>
  );
}
