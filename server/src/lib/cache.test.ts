import { describe, expect, it } from 'vitest';
import { MemoryCache } from './cache.ts';

describe('MemoryCache', () => {
  it('trả dữ liệu trong TTL và gọi lại nguồn khi hết TTL', async () => {
    let clock = 1_000_000;
    let calls = 0;
    const cache = new MemoryCache<string>({
      ttlMs: 5 * 60 * 1000,
      maxStaleMs: 30 * 60 * 1000,
      now: () => clock,
    });

    const first = await cache.getOrFetch(async () => `v${++calls}`);
    expect(first).toEqual({
      value: 'v1',
      fetchedAt: new Date(1_000_000).toISOString(),
      stale: false,
    });

    clock += 4 * 60 * 1000;
    const cached = await cache.getOrFetch(async () => `v${++calls}`);
    expect(cached.value).toBe('v1');
    expect(calls).toBe(1);

    clock += 2 * 60 * 1000;
    const refreshed = await cache.getOrFetch(async () => `v${++calls}`);
    expect(refreshed.value).toBe('v2');
    expect(refreshed.stale).toBe(false);
    expect(calls).toBe(2);
  });

  it('gộp nhiều request đồng thời thành một lượt gọi nguồn', async () => {
    let calls = 0;
    const cache = new MemoryCache<number>();
    const loader = async () => {
      calls++;
      await new Promise(resolve => setTimeout(resolve, 20));
      return calls;
    };

    const results = await Promise.all([
      cache.getOrFetch(loader),
      cache.getOrFetch(loader),
      cache.getOrFetch(loader),
    ]);

    expect(calls).toBe(1);
    expect(results.map(r => r.value)).toEqual([1, 1, 1]);
  });

  it('trả dữ liệu cũ với stale=true trong vòng 30 phút khi nguồn lỗi và ném lỗi sau 30 phút', async () => {
    let clock = 2_000_000;
    const cache = new MemoryCache<string>({
      ttlMs: 5 * 60 * 1000,
      maxStaleMs: 30 * 60 * 1000,
      now: () => clock,
    });

    await cache.getOrFetch(async () => 'ok');

    clock += 10 * 60 * 1000;
    const stale = await cache.getOrFetch(async () => {
      throw new Error('upstream down');
    });
    expect(stale.value).toBe('ok');
    expect(stale.stale).toBe(true);

    clock += 21 * 60 * 1000;
    await expect(
      cache.getOrFetch(async () => {
        throw new Error('upstream still down');
      })
    ).rejects.toThrow('upstream still down');
  });

  it('sau lượt tải lỗi, trả ngay số cũ trong 30 giây không gọi lại nguồn', async () => {
    let clock = 3_000_000;
    let calls = 0;
    const cache = new MemoryCache<string>({
      ttlMs: 5 * 60 * 1000,
      maxStaleMs: 30 * 60 * 1000,
      errorBackoffMs: 30_000,
      now: () => clock,
    });

    await cache.getOrFetch(async () => {
      calls++;
      return 'v1';
    });
    expect(calls).toBe(1);

    clock += 6 * 60 * 1000;
    const failed = await cache.getOrFetch(async () => {
      calls++;
      throw new Error('odoo down');
    });
    expect(failed.value).toBe('v1');
    expect(failed.stale).toBe(true);
    expect(calls).toBe(2);

    // Trong 30 giây kế tiếp không gọi lại nguồn
    clock += 10_000;
    const duringBackoff = await cache.getOrFetch(async () => {
      calls++;
      return 'v2';
    });
    expect(duringBackoff.value).toBe('v1');
    expect(duringBackoff.stale).toBe(true);
    expect(calls).toBe(2);

    // Qua 30 giây gọi lại nguồn bình thường
    clock += 21_000;
    const recovered = await cache.getOrFetch(async () => {
      calls++;
      return 'v2';
    });
    expect(recovered.value).toBe('v2');
    expect(recovered.stale).toBe(false);
    expect(calls).toBe(3);
  });

  it('khi hết hạn mà lượt tải chạy quá ngưỡng chờ thì trả ngay số cũ stale=true', async () => {
    let clock = 4_000_000;
    let resolveSlow!: (value: string) => void;
    const cache = new MemoryCache<string>({
      ttlMs: 1_000,
      maxStaleMs: 30 * 60 * 1000,
      staleWaitTimeoutMs: 40,
      now: () => clock,
    });

    await cache.getOrFetch(async () => 'v1');
    clock += 5_000;

    let loaderCalls = 0;
    const slowLoader = () => {
      loaderCalls++;
      return new Promise<string>(resolve => {
        resolveSlow = resolve;
      });
    };

    const started = Date.now();
    const res1 = await cache.getOrFetch(slowLoader);
    const elapsed = Date.now() - started;

    expect(res1.value).toBe('v1');
    expect(res1.stale).toBe(true);
    expect(elapsed).toBeLessThan(300);
    expect(loaderCalls).toBe(1);

    // Request đến sau khi lượt tải đã chạy quá 40ms phải nhận số cũ ngay lập tức
    clock += 100;
    const res2 = await cache.getOrFetch(slowLoader);
    expect(res2.value).toBe('v1');
    expect(res2.stale).toBe(true);
    expect(loaderCalls).toBe(1);

    // Khi lượt tải nền hoàn tất, dữ liệu mới được cập nhật vào bộ nhớ đệm
    resolveSlow('v2');
    await new Promise(resolve => setTimeout(resolve, 10));
    const res3 = await cache.getOrFetch(slowLoader);
    expect(res3.value).toBe('v2');
    expect(res3.stale).toBe(false);
    expect(loaderCalls).toBe(1);
  });
});
