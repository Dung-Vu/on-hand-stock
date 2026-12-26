import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryCache } from './cache.ts';

describe('MemoryCache (SWR & fake clock)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T08:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('nhánh 1 (< TTL): trả luôn không gọi nguồn; nhánh 2 (TTL..15p): trả ngay stale=false và làm mới nền 1 lần', async () => {
    let calls = 0;
    let resolveBg!: (value: string) => void;
    const cache = new MemoryCache<string>();

    const first = await cache.getOrFetch(async () => `v${++calls}`);
    expect(first).toEqual({
      value: 'v1',
      fetchedAt: '2026-12-26T08:00:00.000Z',
      stale: false,
    });

    // Tuổi 4 phút (< 5 phút): trả luôn, không gọi nguồn
    await vi.advanceTimersByTimeAsync(4 * 60 * 1000);
    const fresh = await cache.getOrFetch(async () => `v${++calls}`);
    expect(fresh).toEqual({ value: 'v1', fetchedAt: '2026-12-26T08:00:00.000Z', stale: false });
    expect(calls).toBe(1);

    // Tuổi 6 phút (5 <= tuổi < 15 phút): 20 request cùng lúc đều nhận v1 ngay với stale=false, chỉ 1 lượt nền chạy
    await vi.advanceTimersByTimeAsync(2 * 60 * 1000);
    const slowBg = () => {
      calls++;
      return new Promise<string>(resolve => {
        resolveBg = resolve;
      });
    };
    const batch = await Promise.all(Array.from({ length: 20 }, () => cache.getOrFetch(slowBg)));
    expect(calls).toBe(2);
    expect(batch.every(r => r.value === 'v1' && r.stale === false && r.fetchedAt === first.fetchedAt)).toBe(true);

    // Lượt nền hoàn tất -> các request sau nhận số mới với fetchedAt mới
    await vi.advanceTimersByTimeAsync(3_000);
    resolveBg('v2');
    await Promise.resolve();
    const afterBg = await cache.getOrFetch(async () => `v${++calls}`);
    expect(afterBg).toEqual({
      value: 'v2',
      fetchedAt: '2026-12-26T08:06:03.000Z',
      stale: false,
    });
    expect(calls).toBe(2);
  });

  it('lượt nền lỗi không sinh unhandledRejection; các lần sau trả stale=true cho tới khi tải lại thành công', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);

    try {
      let calls = 0;
      let shouldFail = false;
      const cache = new MemoryCache<string>();
      const loader = async () => {
        calls++;
        if (shouldFail) throw new Error('odoo timeout');
        return `v${calls}`;
      };

      await cache.getOrFetch(loader);
      expect(calls).toBe(1);

      // Tuổi 6 phút: trả v1 ngay (stale=false) và khởi động lượt nền sẽ lỗi
      await vi.advanceTimersByTimeAsync(6 * 60 * 1000);
      shouldFail = true;
      const swrRes = await cache.getOrFetch(loader);
      expect(swrRes.value).toBe('v1');
      expect(swrRes.stale).toBe(false);
      await vi.advanceTimersByTimeAsync(0);
      expect(calls).toBe(2);

      // Trong 30 giây backoff sau lỗi: trả ngay stale=true, không gọi lại nguồn
      await vi.advanceTimersByTimeAsync(10_000);
      const inBackoff = await cache.getOrFetch(loader);
      expect(inBackoff.value).toBe('v1');
      expect(inBackoff.stale).toBe(true);
      expect(calls).toBe(2);

      // Sau 30 giây backoff (vẫn < 15 phút): trả ngay stale=true vì lần gọi trước lỗi, đồng thời thử nền lại
      await vi.advanceTimersByTimeAsync(25_000);
      shouldFail = false;
      const retryTrigger = await cache.getOrFetch(loader);
      expect(retryTrigger.value).toBe('v1');
      expect(retryTrigger.stale).toBe(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(calls).toBe(3);

      // Khi lượt nền đã thành công -> trở lại stale=false với dữ liệu mới
      const recovered = await cache.getOrFetch(loader);
      expect(recovered.value).toBe('v3');
      expect(recovered.stale).toBe(false);
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  it('tuổi >= 15 phút hoặc forceRefresh chờ tối đa 15 giây; 9 giây thành công trả stale=false, quá 15 giây trả stale=true', async () => {
    let calls = 0;
    const cache = new MemoryCache<string>();
    await cache.getOrFetch(async () => `v${++calls}`);

    // forceRefresh mất 9 giây (< trần 15 giây) -> chờ xong và trả dữ liệu mới stale=false
    await vi.advanceTimersByTimeAsync(2 * 60 * 1000);
    const nineSecPromise = cache.getOrFetch(
      () =>
        new Promise<string>(resolve => {
          calls++;
          setTimeout(() => resolve('v2'), 9_000);
        }),
      { forceRefresh: true }
    );
    await vi.advanceTimersByTimeAsync(9_000);
    const nineSecRes = await nineSecPromise;
    expect(nineSecRes.value).toBe('v2');
    expect(nineSecRes.stale).toBe(false);

    // Tuổi 16 phút (>= 15 phút) và nguồn treo 20 giây (> trần 15 giây) -> chạm 15 giây trả v2 với stale=true
    await vi.advanceTimersByTimeAsync(16 * 60 * 1000);
    let resolveHung!: (value: string) => void;
    const hungPromise = cache.getOrFetch(
      () =>
        new Promise<string>(resolve => {
          calls++;
          resolveHung = resolve;
        })
    );
    await vi.advanceTimersByTimeAsync(15_000);
    const timedOut = await hungPromise;
    expect(timedOut.value).toBe('v2');
    expect(timedOut.stale).toBe(true);

    // Khi lượt treo xong ở giây thứ 20 -> cập nhật cache sạch sẽ
    await vi.advanceTimersByTimeAsync(5_000);
    resolveHung('v3');
    await Promise.resolve();
    const afterHung = await cache.getOrFetch(async () => `v${++calls}`);
    expect(afterHung.value).toBe('v3');
    expect(afterHung.stale).toBe(false);
  });

  it('quá 30 phút không còn số cũ thì ném lỗi khi nguồn hỏng, và gộp 20 request lạnh thành 1 lượt gọi', async () => {
    let coldCalls = 0;
    const coldCache = new MemoryCache<number>();
    const coldLoader = () =>
      new Promise<number>(resolve => {
        coldCalls++;
        setTimeout(() => resolve(coldCalls), 2_000);
      });

    const coldBatchPromise = Promise.all(
      Array.from({ length: 20 }, () => coldCache.getOrFetch(coldLoader))
    );
    await vi.advanceTimersByTimeAsync(2_000);
    const coldBatch = await coldBatchPromise;
    expect(coldCalls).toBe(1);
    expect(coldBatch.every(r => r.value === 1 && r.stale === false)).toBe(true);

    // Quá 30 phút -> nguồn lỗi phải ném lỗi thay vì trả số quá cũ
    await vi.advanceTimersByTimeAsync(31 * 60 * 1000);
    await expect(
      coldCache.getOrFetch(async () => {
        throw new Error('upstream dead');
      })
    ).rejects.toThrow('upstream dead');
  });

  it('hỗ trợ maxAgeMs 60 giây trả ngay trong cửa sổ SWR và không sinh unhandledRejection nếu lượt nền lỗi sau khi quá 30 phút', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);

    try {
      let rejectBg!: (err: Error) => void;
      let calls = 0;
      const cache = new MemoryCache<string>();
      await cache.getOrFetch(async () => `v${++calls}`);

      // Tuổi 2 phút (60s <= tuổi < 15p) với maxAgeMs=60s -> trả ngay, làm mới nền
      await vi.advanceTimersByTimeAsync(2 * 60 * 1000);
      const immediate = await cache.getOrFetch(
        () =>
          new Promise<string>((_resolve, reject) => {
            calls++;
            rejectBg = reject;
          }),
        { maxAgeMs: 60_000 }
      );
      expect(immediate.value).toBe('v1');
      expect(immediate.stale).toBe(false);
      expect(calls).toBe(2);

      // Giả lập entry quá 30 phút rồi lượt nền mới reject -> vẫn không sinh unhandledRejection
      await vi.advanceTimersByTimeAsync(29 * 60 * 1000);
      rejectBg(new Error('late failure'));
      await vi.advanceTimersByTimeAsync(0);
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });
});
