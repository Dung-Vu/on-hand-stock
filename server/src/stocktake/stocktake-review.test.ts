import { afterEach, describe, expect, it } from 'vitest';
import type { Sheet, SheetLine } from '../../../shared/stocktake.ts';
import { sampleItem, setupStocktakeServer } from './test-harness.ts';

let active: { close: () => Promise<void> } | null = null;
afterEach(async () => {
  if (active) {
    await active.close();
    active = null;
  }
});

describe('stocktake review fixes (items 1, 2, 4)', () => {
  it('mục 1: đếm lại ra cùng con số vẫn phải lấy lại tồn mới và cập nhật chênh lệch; không gửi countedQty mới là chỉ sửa ghi chú', async () => {
    const ctx = await setupStocktakeServer();
    active = ctx;
    const token = await ctx.tokenFor('counter01', 'CounterPass1');
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    ctx.setCatalogItems([sampleItem({ productId: 101, name: 'DEMO-A', onHand: 12 })]);
    const sheet = (await (
      await fetch(`${ctx.baseUrl}/api/stocktake/sheets`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ month: '2026-12', warehouse: 'BONAP' }),
      })
    ).json()) as Sheet;

    // Lần 1: hệ thống 12, đếm 10 -> lệch -2
    const first = (await (
      await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/lines/101`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ countedQty: 10, note: 'lệch lần 1' }),
      })
    ).json()) as SheetLine;
    expect(first.systemQty).toBe(12);
    expect(first.difference).toBe(-2);

    // Kế toán sửa Odoo về 10; nhân viên chỉ sửa ghi chú (KHÔNG gửi countedQty) -> giữ nguyên lệch -2
    ctx.setCatalogItems([sampleItem({ productId: 101, name: 'DEMO-A', onHand: 10 })]);
    const noteOnly = (await (
      await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/lines/101`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ note: 'chờ kế toán kiểm tra' }),
      })
    ).json()) as SheetLine;
    expect(noteOnly.systemQty).toBe(12);
    expect(noteOnly.difference).toBe(-2);
    expect(noteOnly.countedAt).toBe(first.countedAt);

    // Nhân viên đếm lại vẫn ra 10 (gửi countedQty: 10) -> phải lấy lại tồn Odoo = 10 và thành Khớp (0)
    const recounted = (await (
      await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/lines/101`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ countedQty: 10, note: 'đếm lại khớp' }),
      })
    ).json()) as SheetLine;
    expect(recounted.systemQty).toBe(10);
    expect(recounted.countedQty).toBe(10);
    expect(recounted.difference).toBe(0);
  });

  it('mục 2: khi catalog stale nhưng fetchedAt mới hơn mốc system_qty trong DB thì dùng số catalog; cũ hơn mới giữ số cũ', async () => {
    const ctx = await setupStocktakeServer();
    active = ctx;
    const token = await ctx.tokenFor('counter01', 'CounterPass1');
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    ctx.setCatalogFetchedAt('2026-12-01T08:00:00.000Z');
    ctx.setCatalogItems([sampleItem({ productId: 101, name: 'DEMO-A', onHand: 10 })]);
    const sheet = (await (
      await fetch(`${ctx.baseUrl}/api/stocktake/sheets`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ month: '2026-12', warehouse: 'BONAP' }),
      })
    ).json()) as Sheet;

    // Lùi created_at của dòng về 2026-12-01 để mô phỏng phiếu lập từ tuần trước
    await ctx.db.query(
      `UPDATE stocktake_lines SET created_at = '2026-12-01T08:00:00.000Z' WHERE session_id = $1`,
      [sheet.id]
    );

    // Catalog stale nhưng fetchedAt (2026-12-08) mới hơn mốc lập phiếu -> dùng số 15 của catalog
    ctx.setCatalogMode('stale');
    ctx.setCatalogFetchedAt('2026-12-08T08:00:00.000Z');
    ctx.setCatalogItems([sampleItem({ productId: 101, name: 'DEMO-A', onHand: 15 })]);
    const countWithNewerStale = (await (
      await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/lines/101`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ countedQty: 14, note: '' }),
      })
    ).json()) as SheetLine;
    expect(countWithNewerStale.systemQty).toBe(15);
    expect(countWithNewerStale.difference).toBe(-1);

    // Lần sau catalog stale có fetchedAt CŨ hơn lần đếm trước (2026-12-05 < 2026-12-08) -> giữ nguyên 15
    ctx.setCatalogFetchedAt('2026-12-05T08:00:00.000Z');
    ctx.setCatalogItems([sampleItem({ productId: 101, name: 'DEMO-A', onHand: 99 })]);
    const countWithOlderStale = (await (
      await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/lines/101`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ countedQty: 13, note: '' }),
      })
    ).json()) as SheetLine;
    expect(countWithOlderStale.systemQty).toBe(15);
    expect(countWithOlderStale.difference).toBe(-2);
  });

  it('mục 4: gõ sai tên kho hoặc kho không có món nào trả 400 WAREHOUSE_EMPTY và không tạo phiếu', async () => {
    const ctx = await setupStocktakeServer();
    active = ctx;
    const token = await ctx.tokenFor('counter01', 'CounterPass1');
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    const res = await fetch(`${ctx.baseUrl}/api/stocktake/sheets`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ month: '2026-12', warehouse: 'KHO-KHONG-TON-TAI' }),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: 'WAREHOUSE_EMPTY' } });

    const listRes = await fetch(`${ctx.baseUrl}/api/stocktake/sheets`, { headers });
    expect(await listRes.json()).toEqual([]);
  });
});
