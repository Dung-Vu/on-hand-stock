export interface CacheResult<T> {
  value: T;
  fetchedAt: string;
  stale: boolean;
}

export interface MemoryCacheOptions {
  ttlMs?: number;
  maxStaleMs?: number;
  now?: () => number;
}

const DEFAULT_TTL_MS = 5 * 60 * 1000;
const DEFAULT_MAX_STALE_MS = 30 * 60 * 1000;

export class MemoryCache<T> {
  private readonly ttlMs: number;
  private readonly maxStaleMs: number;
  private readonly now: () => number;
  private entry: { value: T; fetchedAt: number } | null = null;
  private inflight: Promise<CacheResult<T>> | null = null;

  constructor(options: MemoryCacheOptions = {}) {
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
    this.maxStaleMs = options.maxStaleMs ?? DEFAULT_MAX_STALE_MS;
    this.now = options.now ?? (() => Date.now());
  }

  peek(): CacheResult<T> | null {
    if (!this.entry) return null;
    const age = this.now() - this.entry.fetchedAt;
    if (age > this.maxStaleMs) return null;
    return {
      value: this.entry.value,
      fetchedAt: new Date(this.entry.fetchedAt).toISOString(),
      stale: age >= this.ttlMs,
    };
  }

  async getOrFetch(
    loader: () => Promise<T>,
    options: { forceRefresh?: boolean; maxAgeMs?: number } = {}
  ): Promise<CacheResult<T>> {
    const effectiveTtl = options.maxAgeMs !== undefined ? Math.min(this.ttlMs, options.maxAgeMs) : this.ttlMs;
    if (!options.forceRefresh && this.entry && this.now() - this.entry.fetchedAt < effectiveTtl) {
      return {
        value: this.entry.value,
        fetchedAt: new Date(this.entry.fetchedAt).toISOString(),
        stale: false,
      };
    }

    // Gộp các request đồng thời vào một lượt gọi nguồn duy nhất
    if (this.inflight) return this.inflight;

    this.inflight = (async () => {
      try {
        const value = await loader();
        const fetchedAt = this.now();
        this.entry = { value, fetchedAt };
        return { value, fetchedAt: new Date(fetchedAt).toISOString(), stale: false };
      } catch (error) {
        if (this.entry && this.now() - this.entry.fetchedAt <= this.maxStaleMs) {
          return {
            value: this.entry.value,
            fetchedAt: new Date(this.entry.fetchedAt).toISOString(),
            stale: true,
          };
        }
        throw error;
      } finally {
        this.inflight = null;
      }
    })();

    return this.inflight;
  }
}
