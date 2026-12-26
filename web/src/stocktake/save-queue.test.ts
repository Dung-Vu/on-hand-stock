import { describe, expect, it } from 'vitest';
import type { SheetLine } from '@shared/stocktake';
import { RequestError } from '../api/client';
import type { LinePatchBody } from './api';
import { readPendingMap } from './pending';
import {
  BACKOFF_DELAYS_MS,
  createEnterBlurGuard,
  createSaveQueue,
  type DroppedItemNotice,
} from './save-queue';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
}

function makeLine(productId: number, countedQty: number | null, note = ''): SheetLine {
  return {
    productId,
    name: `Ghế ăn ${productId}`,
    category: 'DINING CHAIR',
    company: 'ordinaire',
    unit: 'Units',
    systemQty: 10,
    countedQty,
    difference: countedQty === null ? null : countedQty - 10,
    note,
    countedBy: countedQty === null ? null : 'admin',
    countedAt: countedQty === null ? null : '2026-12-26T08:00:00Z',
  };
}

describe('save-queue (hàng đợi tuần tự, không mất số)', () => {
  it('A1: gửi tuần tự một luồng duy nhất, bản mới không bị bản cũ ghi đè', async () => {
    const storage = createMemoryStorage();
    let inFlight = 0;
    let maxInFlight = 0;
    const sent: Array<{ productId: number; body: LinePatchBody }> = [];
    const resolvers: Array<() => void> = [];
    const saved: SheetLine[] = [];

    const queue = createSaveQueue({
      sheetId: 11,
      userId: 1,
      storage,
      resolveProductName: (id) => `Ghế ăn ${id}`,
      send: (productId, body) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        sent.push({ productId, body });
        return new Promise<SheetLine>((resolve) => {
          resolvers.push(() => {
            inFlight -= 1;
            resolve(makeLine(productId, body.countedQty ?? null, body.note ?? ''));
          });
        });
      },
      onPendingChange: () => {},
      onSaved: (line) => saved.push(line),
      onDropped: () => {},
    });

    queue.enqueue(101, { countedQty: 5 });
    // Trong lúc lần gửi 5 chưa xong, người dùng sửa lại thành 8 rồi thành 9.
    queue.enqueue(101, { countedQty: 8 });
    queue.enqueue(101, { countedQty: 9 });

    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toEqual({ countedQty: 5 });
    expect(maxInFlight).toBe(1);

    // Cho lần gửi 1 hoàn tất -> hàng đợi tự gửi ngay bản mới nhất (9), không gửi bản trung gian 8.
    resolvers.shift()?.();
    await Promise.resolve();
    await Promise.resolve();

    expect(sent).toHaveLength(2);
    expect(sent[1]?.body).toEqual({ countedQty: 9 });
    expect(maxInFlight).toBe(1);

    resolvers.shift()?.();
    await queue.whenIdle();

    expect(saved[saved.length - 1]?.countedQty).toBe(9);
    expect(readPendingMap(11, 1, storage)).toEqual({});
  });

  it('A2: giữ số khi gặp 429/403/401/5xx/lỗi mạng; chỉ bỏ khi 400/404/409 kèm thông báo tên món + số', async () => {
    for (const err of [
      new RequestError('Quá nhiều lần', 'RATE_LIMITED', 429),
      new RequestError('Không có quyền', 'FORBIDDEN', 403),
      new RequestError('Hết phiên', 'UNAUTHENTICATED', 401),
      new RequestError('Lỗi máy chủ', 'HTTP_503', 503),
      new RequestError('Mất mạng', 'NETWORK_ERROR'),
    ]) {
      const storage = createMemoryStorage();
      const dropped: DroppedItemNotice[] = [];
      const queue = createSaveQueue({
        sheetId: 11,
        userId: 1,
        storage,
        resolveProductName: () => 'Ghế ăn X',
        send: async () => {
          throw err;
        },
        scheduleRetry: () => 0 as unknown as ReturnType<typeof setTimeout>,
        cancelRetry: () => {},
        onPendingChange: () => {},
        onSaved: () => {},
        onDropped: (notice) => dropped.push(notice),
      });

      queue.enqueue(101, { countedQty: 5 });
      await queue.whenIdle();

      expect(dropped).toHaveLength(0);
      expect(readPendingMap(11, 1, storage)[101]?.countedQty).toBe(5);
    }

    // 409 phiếu đã chốt -> bỏ khỏi hàng đợi và báo rõ tên món + con số.
    const storage409 = createMemoryStorage();
    const dropped409: DroppedItemNotice[] = [];
    let lockedNotified = false;
    const q409 = createSaveQueue({
      sheetId: 11,
      userId: 1,
      storage: storage409,
      resolveProductName: () => 'Ghế ăn X',
      send: async () => {
        throw new RequestError('Phiếu đã chốt', 'SHEET_LOCKED', 409);
      },
      onPendingChange: () => {},
      onSaved: () => {},
      onDropped: (n) => dropped409.push(n),
      onSheetLocked: () => {
        lockedNotified = true;
      },
    });

    q409.enqueue(101, { countedQty: 5 });
    await q409.whenIdle();

    expect(readPendingMap(11, 1, storage409)).toEqual({});
    expect(lockedNotified).toBe(true);
    expect(dropped409).toHaveLength(1);
    expect(dropped409[0]?.message).toBe('Ghế ăn X: số đếm 5 chưa được lưu vì phiếu đã chốt.');
  });

  it('A3: một món lỗi 404 không chặn món sau; lỗi mạng/5xx/429 dừng lượt và giãn 2, 5, 15, 30 giây', async () => {
    const storage = createMemoryStorage();
    const saved: number[] = [];
    const dropped: DroppedItemNotice[] = [];

    // Chặn tự chạy trước khi nạp 3 món để chắc chắn 101 (404), 102 (400) đứng trước 103 (hợp lệ).
    let online = false;
    const qBatch = createSaveQueue({
      sheetId: 12,
      userId: 1,
      storage,
      isOnline: () => online,
      resolveProductName: (id) =>
        id === 101 ? 'Món bị xoá' : id === 102 ? 'Món sai số' : 'Món hợp lệ',
      send: async (productId, body) => {
        if (productId === 101) throw new RequestError('Không thấy', 'NOT_FOUND', 404);
        if (productId === 102) throw new RequestError('Số đếm không hợp lệ', 'INVALID_INPUT', 400);
        return makeLine(productId, body.countedQty ?? null);
      },
      onPendingChange: () => {},
      onSaved: (line) => saved.push(line.productId),
      onDropped: (n) => dropped.push(n),
    });
    qBatch.enqueue(101, { countedQty: 4 });
    qBatch.enqueue(102, { countedQty: 9 });
    qBatch.enqueue(103, { countedQty: 7 });
    online = true;
    await qBatch.flush({ resetBackoff: true });

    expect(dropped.map((d) => d.productId)).toEqual([101, 102]);
    expect(dropped[0]?.message).toContain('Món bị xoá: số đếm 4 chưa được lưu');
    expect(dropped[1]?.message).toContain('Món sai số: số đếm 9 chưa được lưu');
    expect(saved).toEqual([103]);
    expect(readPendingMap(12, 1, storage)).toEqual({});

    // Kiểm tra giãn nhịp 2, 5, 15, 30 giây và dừng cả lượt khi 429/5xx.
    const delays: number[] = [];
    const scheduledFns: Array<() => void> = [];
    const attempted: number[] = [];
    const storageRetry = createMemoryStorage();
    let onlineRetry = false;
    const qRetry = createSaveQueue({
      sheetId: 13,
      userId: 1,
      storage: storageRetry,
      isOnline: () => onlineRetry,
      resolveProductName: (id) => `Món ${id}`,
      send: async (productId) => {
        attempted.push(productId);
        throw new RequestError('Quá tải', 'RATE_LIMITED', 429);
      },
      scheduleRetry: (ms, fn) => {
        delays.push(ms);
        scheduledFns.push(fn);
        return delays.length as unknown as ReturnType<typeof setTimeout>;
      },
      cancelRetry: () => {},
      onPendingChange: () => {},
      onSaved: () => {},
      onDropped: () => {},
    });

    qRetry.enqueue(201, { countedQty: 1 });
    qRetry.enqueue(202, { countedQty: 2 });
    onlineRetry = true;
    await qRetry.flush();
    // Dừng cả lượt ngay ở 201, không gọi 202.
    expect(attempted).toEqual([201]);

    // Đang chờ giãn nhịp: gọi flush() thường (như poll 20 giây) không được gọi sớm.
    await qRetry.flush();
    expect(attempted).toEqual([201]);

    // Kích hoạt 4 lần thử lại để kiểm tra đủ dãy giãn 2s, 5s, 15s, 30s, 30s.
    for (let i = 0; i < 4; i++) {
      const fn = scheduledFns.shift();
      fn?.();
      await qRetry.whenIdle();
    }
    expect(delays).toEqual([...BACKOFF_DELAYS_MS, 30_000]);
  });

  it('A4: bỏ bản tải nền (GET/refresh) nếu có lần lưu bắt đầu hoặc xong sau khi GET khởi hành', async () => {
    const storage = createMemoryStorage();
    let resolvePut!: () => void;
    const queue = createSaveQueue({
      sheetId: 11,
      userId: 1,
      storage,
      resolveProductName: () => 'Ghế X',
      send: (id, body) =>
        new Promise((resolve) => {
          resolvePut = () => resolve(makeLine(id, body.countedQty ?? null));
        }),
      onPendingChange: () => {},
      onSaved: () => {},
      onDropped: () => {},
    });

    const vBefore = queue.getVersion();
    expect(queue.isFetchStale(vBefore)).toBe(false);

    // GET khởi hành tại vBefore, sau đó người dùng bắt đầu lưu -> GET trở thành cũ.
    queue.enqueue(101, { countedQty: 6 });
    expect(queue.isFetchStale(vBefore)).toBe(true);

    // GET khởi hành trong lúc PUT đang chạy, rồi PUT hoàn tất -> GET vẫn là bản cũ.
    const vDuring = queue.getVersion();
    resolvePut();
    await queue.whenIdle();
    expect(queue.isFetchStale(vDuring)).toBe(true);

    // GET khởi hành sau khi PUT đã xong và không có sửa mới -> hợp lệ.
    const vAfter = queue.getVersion();
    expect(queue.isFetchStale(vAfter)).toBe(false);
  });

  it('A6: Enter gửi rồi nhảy món gây blur không gửi lần thứ hai', () => {
    const guard = createEnterBlurGuard();
    // Người dùng nhấn Enter -> gửi 1 lần và đánh dấu bỏ qua blur kế tiếp.
    guard.markSubmittedByEnter();
    expect(guard.consumeBlurSkip()).toBe(true);
    // Lần blur thứ hai (nếu người dùng quay lại sửa và rời ô) phải hoạt động bình thường.
    expect(guard.consumeBlurSkip()).toBe(false);
  });

  it('Rời phiếu khi đang gửi: gửi nốt món còn lại, không để sót trong hàng đợi', async () => {
    const storage = createMemoryStorage();
    const sent: number[] = [];
    const queue = createSaveQueue({
      sheetId: 11, userId: 1, storage,
      resolveProductName: String,
      send: async (productId, body) => {
        sent.push(productId);
        await Promise.resolve();
        return makeLine(productId, body.countedQty ?? null);
      },
      onPendingChange: () => {}, onSaved: () => {}, onDropped: () => {},
    });
    queue.enqueue(101, { countedQty: 5 });
    queue.enqueue(102, { countedQty: 6 });
    queue.dispose();
    await queue.whenIdle();
    expect(sent).toEqual([101, 102]);
    expect(readPendingMap(11, 1, storage)).toEqual({});
  });

  it('Mở lại phiếu và sửa số khi hàng đợi cũ chưa gửi xong: không xoá số mới', async () => {
    const storage = createMemoryStorage();
    let release = () => {};
    const base = {
      sheetId: 11, userId: 1, storage,
      resolveProductName: String,
      onPendingChange: () => {}, onSaved: () => {}, onDropped: () => {},
    };
    const old = createSaveQueue({
      ...base,
      send: (id) => new Promise<SheetLine>((ok) => { release = () => ok(makeLine(id, 5)); }),
    });
    old.enqueue(101, { countedQty: 5 });
    old.dispose();
    const next = createSaveQueue({ ...base, isOnline: () => false, send: async (id) => makeLine(id, 7) });
    next.enqueue(101, { countedQty: 7 });
    release();
    await old.whenIdle();
    expect(readPendingMap(11, 1, storage)[101]?.countedQty).toBe(7);
  });
});
