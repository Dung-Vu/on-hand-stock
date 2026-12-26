export interface CacheResult<T> {
  value: T;
  fetchedAt: string;
  stale: boolean;
}

export interface MemoryCacheOptions {
  ttlMs?: number;
  swrMaxAgeMs?: number;
  maxStaleMs?: number;
  errorBackoffMs?: number;
  staleWaitTimeoutMs?: number;
  now?: () => number;
}

const DEFAULT_TTL_MS = 5 * 60 * 1000;
const DEFAULT_SWR_MAX_AGE_MS = 15 * 60 * 1000;
const DEFAULT_MAX_STALE_MS = 30 * 60 * 1000;
const DEFAULT_ERROR_BACKOFF_MS = 30_000;
const DEFAULT_STALE_WAIT_TIMEOUT_MS = 15_000;

export class MemoryCache<T> {
  private readonly ttlMs: number;
  private readonly swrMaxAgeMs: number;
  private readonly maxStaleMs: number;
  private readonly errorBackoffMs: number;
  private readonly staleWaitTimeoutMs: number;
  private readonly now: () => number;
  private entry: { value: T; fetchedAt: number } | null = null;
  private inflight: Promise<CacheResult<T>> | null = null;
  private inflightStartedAt: number | null = null;
  private lastErrorAt: number | null = null;
  private lastFetchFailed = false;

  constructor(options: MemoryCacheOptions = {}) {
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
    this.swrMaxAgeMs = options.swrMaxAgeMs ?? DEFAULT_SWR_MAX_AGE_MS;
    this.maxStaleMs = options.maxStaleMs ?? DEFAULT_MAX_STALE_MS;
    this.errorBackoffMs = options.errorBackoffMs ?? DEFAULT_ERROR_BACKOFF_MS;
    this.staleWaitTimeoutMs = options.staleWaitTimeoutMs ?? DEFAULT_STALE_WAIT_TIMEOUT_MS;
    this.now = options.now ?? (() => Date.now());
  }

  private formatEntry(stale: boolean): CacheResult<T> | null {
    if (!this.entry) return null;
    if (this.now() - this.entry.fetchedAt > this.maxStaleMs) return null;
    return {
      value: this.entry.value,
      fetchedAt: new Date(this.entry.fetchedAt).toISOString(),
      stale,
    };
  }

  private ensureInflight(loader: () => Promise<T>): Promise<CacheResult<T>> {
    if (this.inflight) return this.inflight;

    this.inflightStartedAt = this.now();
    this.inflight = (async () => {
      try {
        const value = await loader();
        const fetchedAt = this.now();
        this.entry = { value, fetchedAt };
        this.lastErrorAt = null;
        this.lastFetchFailed = false;
        return { value, fetchedAt: new Date(fetchedAt).toISOString(), stale: false };
      } catch (error) {
        this.lastErrorAt = this.now();
        this.lastFetchFailed = true;
        const stale = this.formatEntry(true);
        if (stale) return stale;
        throw error;
      } finally {
        this.inflight = null;
        this.inflightStartedAt = null;
      }
    })();

    // Gắn catch rỗng để lượt nền lỗi (kể cả khi entry quá 30 phút) không gây unhandledRejection
    this.inflight.catch(() => {});
    return this.inflight;
  }

  peek(): CacheResult<T> | null {
    return this.formatEntry(this.lastFetchFailed);
  }

  async getOrFetch(
    loader: () => Promise<T>,
    options: { forceRefresh?: boolean; maxAgeMs?: number } = {}
  ): Promise<CacheResult<T>> {
    const current = this.now();
    const effectiveTtl =
      options.maxAgeMs !== undefined ? Math.min(this.ttlMs, options.maxAgeMs) : this.ttlMs;
    const age = this.entry ? current - this.entry.fetchedAt : Number.POSITIVE_INFINITY;

    // Đang trong 30 giây backoff sau lỗi: trả ngay số cũ nếu còn hạn tối đa, không gọi nguồn
    if (this.lastErrorAt !== null && current - this.lastErrorAt < this.errorBackoffMs) {
      const stale = this.formatEntry(true);
      if (stale) return stale;
    }

    if (!options.forceRefresh && this.entry && age < effectiveTtl && !this.lastFetchFailed) {
      return {
        value: this.entry.value,
        fetchedAt: new Date(this.entry.fetchedAt).toISOString(),
        stale: false,
      };
    }

    // Trong cửa sổ < 15 phút: trả số đang có ngay và làm mới ở nền bằng đúng 1 lượt gọi nguồn
    if (!options.forceRefresh && this.entry && age < this.swrMaxAgeMs) {
      this.ensureInflight(loader);
      return {
        value: this.entry.value,
        fetchedAt: new Date(this.entry.fetchedAt).toISOString(),
        stale: this.lastFetchFailed,
      };
    }

    const inflight = this.ensureInflight(loader);
    const stale = this.formatEntry(true);
    if (!stale) return inflight;

    const elapsed =
      this.inflightStartedAt !== null ? Math.max(0, this.now() - this.inflightStartedAt) : 0;
    const remainingMs = this.staleWaitTimeoutMs - elapsed;
    if (remainingMs <= 0) return stale;

    return new Promise<CacheResult<T>>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        resolve(stale);
      }, remainingMs);

      inflight.then(
        result => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(result);
        },
        err => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      );
    });
  }
}
