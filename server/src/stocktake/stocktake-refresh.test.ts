import { afterEach, describe, expect, it } from 'vitest';
import type { Sheet } from '../../../shared/stocktake.ts';
import { sampleItem, setupStocktakeServer } from './test-harness.ts';

let active: { close: () => Promise<void> } | null = null;
afterEach(async () => {
  if (active) {
    await active.close();
    active = null;
  }
});

describe('POST /api/stocktake/sheets/:id/refresh', () => {
  it('thêm món mới về kho, cập nhật tồn món chưa đếm (gồm món về 0), giữ nguyên món đã đếm', async () => {
    const ctx = await setupStocktakeServer();
    active = ctx;
    const token = await ctx.tokenFor('counter01', 'CounterPass1');
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    ctx.setCatalogItems([
      sampleItem({ productId: 101, name: 'DEMO-COUNTED', onHand: 10 }),
      sampleItem({ productId: 102, name: 'DEMO-UNCOUNTED', onHand: 20 }),
      sampleItem({ productId: 103, name: 'DEMO-SOLD-OUT', onHand: 5 }),
    ]);

    const sheet = (await (
      await fetch(`${ctx.baseUrl}/api/stocktake/sheets`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ month: '2026-12', warehouse: 'BONAP' }),
      })
    ).json()) as Sheet;

    // Đếm món 101 với số đếm 9 (lệch -1)
    await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/lines/101`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ countedQty: 9, note: 'đã đếm xong' }),
    });

    // Hàng biến động: 101 đổi 10 -> 50 (đã đếm nên phải giữ 10), 102 đổi 20 -> 35, 103 hết hàng, 105 mới về kho
    ctx.setCatalogItems([
      sampleItem({ productId: 101, name: 'DEMO-COUNTED', onHand: 50 }),
      sampleItem({ productId: 102, name: 'DEMO-UNCOUNTED', onHand: 35 }),
      sampleItem({ productId: 105, name: 'DEMO-NEW-ARRIVAL', company: 'ordinaire', onHand: 8, unit: 'm' }),
    ]);

    const refreshRes = await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/refresh`, {
      method: 'POST',
      headers,
    });
    expect(refreshRes.status).toBe(200);
    const refreshed = (await refreshRes.json()) as Sheet;

    expect(refreshed.total).toBe(4);
    expect(refreshed.counted).toBe(1);

    const byId = new Map(refreshed.lines.map(line => [line.productId, line]));
    expect(byId.get(101)).toMatchObject({
      systemQty: 10,
      countedQty: 9,
      difference: -1,
      note: 'đã đếm xong',
    });
    expect(byId.get(102)).toMatchObject({ systemQty: 35, countedQty: null });
    expect(byId.get(103)).toMatchObject({ systemQty: 0, countedQty: null });
    expect(byId.get(105)).toMatchObject({
      name: 'DEMO-NEW-ARRIVAL',
      company: 'ordinaire',
      unit: 'm',
      systemQty: 8,
      countedQty: null,
    });
  });

  it('Odoo lỗi trả phiếu như cũ; phiếu đã chốt không đổi gì; đồng thời với đếm không ghi đè món vừa đếm', async () => {
    const ctx = await setupStocktakeServer();
    active = ctx;
    const token = await ctx.tokenFor('counter01', 'CounterPass1');
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    ctx.setCatalogItems([
      sampleItem({ productId: 101, name: 'DEMO-A', onHand: 10 }),
      sampleItem({ productId: 102, name: 'DEMO-B', onHand: 20 }),
    ]);
    const sheet = (await (
      await fetch(`${ctx.baseUrl}/api/stocktake/sheets`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ month: '2026-12', warehouse: 'BONAP' }),
      })
    ).json()) as Sheet;

    // Odoo lỗi -> trả phiếu hiện tại không đổi gì
    ctx.setCatalogMode('throw');
    const onErr = await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/refresh`, {
      method: 'POST',
      headers,
    });
    expect(onErr.status).toBe(200);
    expect(((await onErr.json()) as Sheet).lines.map(l => [l.productId, l.systemQty])).toEqual([
      [101, 10],
      [102, 20],
    ]);

    // Chạy song song đếm món 101 và refresh thêm món 106 -> cả hai thành công và số đếm 101 vẫn giữ nguyên
    ctx.setCatalogMode('ok');
    ctx.setCatalogItems([
      sampleItem({ productId: 101, name: 'DEMO-A', onHand: 10 }),
      sampleItem({ productId: 102, name: 'DEMO-B', onHand: 25 }),
      sampleItem({ productId: 106, name: 'DEMO-CONCURRENT', onHand: 3 }),
    ]);
    const [countRes, refreshRes] = await Promise.all([
      fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/lines/101`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ countedQty: 8, note: 'đếm song song' }),
      }),
      fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/refresh`, {
        method: 'POST',
        headers,
      }),
    ]);
    expect(countRes.status).toBe(200);
    expect(refreshRes.status).toBe(200);

    const afterRace = (await (
      await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}`, { headers })
    ).json()) as Sheet;
    const line101 = afterRace.lines.find(l => l.productId === 101)!;
    expect(line101.countedQty).toBe(8);
    expect(line101.difference).toBe(-2);
    expect(afterRace.lines.find(l => l.productId === 106)?.systemQty).toBe(3);

    // Chốt phiếu rồi refresh với món mới 107 -> trả phiếu 200 nhưng KHÔNG thêm món 107 và KHÔNG đổi số 102
    await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/lock`, {
      method: 'POST',
      headers,
    });
    ctx.setCatalogItems([
      sampleItem({ productId: 102, name: 'DEMO-B', onHand: 999 }),
      sampleItem({ productId: 107, name: 'DEMO-AFTER-LOCK', onHand: 12 }),
    ]);
    const lockedRefresh = await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/refresh`, {
      method: 'POST',
      headers,
    });
    expect(lockedRefresh.status).toBe(200);
    const lockedSheet = (await lockedRefresh.json()) as Sheet;
    expect(lockedSheet.status).toBe('locked');
    expect(lockedSheet.lines.find(l => l.productId === 107)).toBeUndefined();
    expect(lockedSheet.lines.find(l => l.productId === 102)?.systemQty).toBe(25);
  });

  it('món bị ẩn vì là hàng trưng bày: phiếu cũ giữ số đã đếm và đúng tồn, phiếu mới không có món đó', async () => {
    const ctx = await setupStocktakeServer();
    active = ctx;
    const token = await ctx.tokenFor('counter01', 'CounterPass1');
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
    const call = async (path: string, method: string, body?: unknown) => {
      const res = await fetch(`${ctx.baseUrl}/api/stocktake/sheets${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      expect(res.ok).toBe(true);
      return res.json();
    };

    const sellable = sampleItem({ productId: 201, name: 'DEMO-SELLABLE', onHand: 10 });
    const displayCounted = sampleItem({ productId: 202, name: 'DEMO-DISPLAY-A', category: 'VB / DEMO', onHand: 2 });
    const displayUncounted = sampleItem({ productId: 203, name: 'DEMO-DISPLAY-B', category: 'VB / DEMO', onHand: 4 });

    // Phiếu lập từ trước khi có luật ẩn; dòng của bản cũ không lưu nhóm hàng
    ctx.setCatalogItems([sellable, displayCounted, displayUncounted]);
    const sheet = (await call('', 'POST', { month: '2026-11', warehouse: 'BONAP' })) as Sheet;
    await call(`/${sheet.id}/lines/202`, 'PUT', { countedQty: 1, note: 'vỡ 1' });
    await ctx.db.query('UPDATE stocktake_lines SET category = NULL WHERE session_id = $1', [sheet.id]);

    ctx.setCatalogItems([sellable]);
    ctx.setDisplayOnlyItems([
      displayCounted,
      { ...displayUncounted, onHand: 3 },
      sampleItem({ productId: 204, name: 'DEMO-DISPLAY-NEW', category: 'VB / DEMO', onHand: 5 }),
      sampleItem({ productId: 203, name: 'DEMO-DISPLAY-B', category: 'VB / DEMO', warehouse: 'ORDAP', onHand: 99 }),
    ]);

    const refreshed = (await call(`/${sheet.id}/refresh`, 'POST')) as Sheet;
    const byId = new Map(refreshed.lines.map(line => [line.productId, line]));
    expect([...byId.keys()].sort()).toEqual([201, 202, 203]);
    expect(byId.get(202)).toMatchObject({ systemQty: 2, countedQty: 1, difference: -1, note: 'vỡ 1' });
    expect(byId.get(203)).toMatchObject({ systemQty: 3, countedQty: null });

    // Đếm sau khi món đã bị ẩn vẫn so với tồn thật, không phải với 0
    expect(await call(`/${sheet.id}/lines/203`, 'PUT', { countedQty: 3 })).toMatchObject({
      systemQty: 3,
      countedQty: 3,
      difference: 0,
    });

    const next = (await call('', 'POST', { month: '2026-12', warehouse: 'BONAP' })) as Sheet;
    expect(next.lines.map(line => line.productId)).toEqual([201]);
  });
});
