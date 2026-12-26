import { afterEach, describe, expect, it } from 'vitest';
import type { Sheet, SheetLine, SheetSummary } from '../../../shared/stocktake.ts';
import { sampleItem, setupStocktakeServer } from './test-harness.ts';

let active: { close: () => Promise<void> } | null = null;
afterEach(async () => {
  if (active) {
    await active.close();
    active = null;
  }
});

describe('stocktake module', () => {
  it('chụp mọi món onHand > 0 của cả hai công ty, lập phiếu trùng trả phiếu cũ, và tính chênh lệch theo tồn lúc đếm', async () => {
    const ctx = await setupStocktakeServer();
    active = ctx;
    const counterToken = await ctx.tokenFor('counter01', 'CounterPass1');
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${counterToken}` };

    const create1 = await fetch(`${ctx.baseUrl}/api/stocktake/sheets`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ month: '2026-12', warehouse: 'BONAP' }),
    });
    expect(create1.status).toBe(201);
    const sheet = (await create1.json()) as Sheet;
    expect(sheet.status).toBe('counting');
    expect(sheet.total).toBe(2);
    expect(sheet.lines.map(l => [l.productId, l.company, l.systemQty])).toEqual([
      [101, 'bonario', 10],
      [102, 'ordinaire', 20],
    ]);

    const create2 = await fetch(`${ctx.baseUrl}/api/stocktake/sheets`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ month: '2026-12', warehouse: 'BONAP' }),
    });
    expect(create2.status).toBe(200);
    expect(((await create2.json()) as Sheet).id).toBe(sheet.id);

    ctx.setCatalogItems([
      sampleItem({ productId: 101, name: 'DEMO-BON-A', onHand: 14 }),
      sampleItem({ productId: 102, name: 'DEMO-ORD-B', company: 'ordinaire', onHand: 20, unit: 'm' }),
    ]);

    const count1 = await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/lines/101`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ countedQty: 12.25, note: 'đếm lần 1' }),
    });
    expect(count1.status).toBe(200);
    const line1 = (await count1.json()) as SheetLine;
    expect(ctx.seenMaxAges.at(-1)).toBe(60_000);
    expect(line1.systemQty).toBe(14);
    expect(line1.countedQty).toBe(12.25);
    expect(line1.difference).toBe(-1.75);
    expect(line1.countedBy).toBe('counter01');
    expect(line1.countedAt).not.toBeNull();

    // Chỉ sửa ghi chú (không gửi countedQty) không đụng system_qty và counted_at dù Odoo đã đổi sang 99
    ctx.setCatalogItems([sampleItem({ productId: 101, name: 'DEMO-BON-A', onHand: 99 })]);
    const noteOnly = await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/lines/101`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ note: 'chỉ sửa ghi chú' }),
    });
    const line1AfterNote = (await noteOnly.json()) as SheetLine;
    expect(line1AfterNote.systemQty).toBe(14);
    expect(line1AfterNote.countedAt).toBe(line1.countedAt);
    expect(line1AfterNote.note).toBe('chỉ sửa ghi chú');

    // Khi Odoo lỗi: giữ system_qty cũ (20) và vẫn lưu số đếm
    ctx.setCatalogMode('throw');
    const countOnOdooErr = await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/lines/102`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ countedQty: 18, note: '' }),
    });
    const line2 = (await countOnOdooErr.json()) as SheetLine;
    expect(line2.systemQty).toBe(20);
    expect(line2.countedQty).toBe(18);
    expect(line2.difference).toBe(-2);

    // Khi món đã hết trên Odoo -> system_qty = 0; và countedQty=null xoá số đếm
    ctx.setCatalogMode('ok');
    ctx.setCatalogItems([]);
    const countGone = await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/lines/102`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ countedQty: 1, note: 'còn 1 mẫu' }),
    });
    expect(((await countGone.json()) as SheetLine).systemQty).toBe(0);

    const cleared = await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/lines/102`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ countedQty: null, note: 'huỷ đếm' }),
    });
    expect((await cleared.json()) as SheetLine).toMatchObject({
      countedQty: null,
      difference: null,
      countedBy: null,
      countedAt: null,
    });

    const badDecimal = await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/lines/101`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ countedQty: 1.2345, note: '' }),
    });
    expect(badDecimal.status).toBe(400);
  });

  it('cho phép hai người đếm hai món cùng lúc, chặn ghi khi đã chốt, kiểm quyền admin và ghi audit', async () => {
    const ctx = await setupStocktakeServer();
    active = ctx;
    const adminToken = await ctx.tokenFor('admin01', 'AdminPass123');
    const counterToken = await ctx.tokenFor('counter01', 'CounterPass1');
    const adminHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` };
    const counterHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${counterToken}`,
    };

    const sheet = (await (
      await fetch(`${ctx.baseUrl}/api/stocktake/sheets`, {
        method: 'POST',
        headers: counterHeaders,
        body: JSON.stringify({ month: '2026-12', warehouse: 'BONAP' }),
      })
    ).json()) as Sheet;

    const [r1, r2] = await Promise.all([
      fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/lines/101`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({ countedQty: 10, note: 'admin đếm' }),
      }),
      fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/lines/102`, {
        method: 'PUT',
        headers: counterHeaders,
        body: JSON.stringify({ countedQty: 19, note: 'counter đếm' }),
      }),
    ]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);

    const lockRes = await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/lock`, {
      method: 'POST',
      headers: counterHeaders,
    });
    expect(lockRes.status).toBe(200);
    expect((await lockRes.json()) as SheetSummary).toMatchObject({
      status: 'locked',
      counted: 2,
      different: 1,
      lockedBy: 'counter01',
    });

    const writeLocked = await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/lines/101`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ countedQty: 5, note: '' }),
    });
    expect(writeLocked.status).toBe(409);
    expect(await writeLocked.json()).toMatchObject({ error: { code: 'SHEET_LOCKED' } });

    const counterUnlock = await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/unlock`, {
      method: 'POST',
      headers: counterHeaders,
    });
    expect(counterUnlock.status).toBe(403);

    const counterDelete = await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}`, {
      method: 'DELETE',
      headers: counterHeaders,
    });
    expect(counterDelete.status).toBe(403);

    const adminUnlock = await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}/unlock`, {
      method: 'POST',
      headers: adminHeaders,
    });
    expect(adminUnlock.status).toBe(200);
    expect(((await adminUnlock.json()) as SheetSummary).status).toBe('counting');

    const adminDelete = await fetch(`${ctx.baseUrl}/api/stocktake/sheets/${sheet.id}`, {
      method: 'DELETE',
      headers: adminHeaders,
    });
    expect(adminDelete.status).toBe(204);

    const audits = await ctx.db.query<{ action: string }>(
      `SELECT action FROM audit_log WHERE action IN ('LOCK', 'UNLOCK', 'DELETE_SHEET') ORDER BY id ASC`
    );
    expect(audits.rows.map(r => r.action)).toEqual(['LOCK', 'UNLOCK', 'DELETE_SHEET']);
  });
});
