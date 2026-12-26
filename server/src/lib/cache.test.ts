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
});
