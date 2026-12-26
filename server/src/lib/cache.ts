export interface CacheResult<T> {
  value: T;
  fetchedAt: string;
  stale: boolean;
}

export interface MemoryCacheOptions {
  ttlMs?: number;
  maxStaleMs?: number;
  errorBackoffMs?: number;
  staleWaitTimeoutMs?: number;
  now?: () => number;
}

const DEFAULT_TTL_MS = 5 * 60 * 1000;
const DEFAULT_MAX_STALE_MS = 30 * 60 * 1000;
const DEFAULT_ERROR_BACKOFF_MS = 30_000;
const DEFAULT_STALE_WAIT_TIMEOUT_MS = 5_000;

export class MemoryCache<T> {
  private readonly ttlMs: number;
  private readonly maxStaleMs: number;
  private readonly errorBackoffMs: number;
  private readonly staleWaitTimeoutMs: number;
  private readonly now: () => number;
  private entry: { value: T; fetchedAt: number } | null = null;
  private inflight: Promise<CacheResult<T>> | null = null;
  private inflightStartedAt: number | null = null;
  private lastErrorAt: number | null = null;

  constructor(options: MemoryCacheOptions = {}) {
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
    this.maxStaleMs = options.maxStaleMs ?? DEFAULT_MAX_STALE_MS;
    this.errorBackoffMs = options.errorBackoffMs ?? DEFAULT_ERROR_BACKOFF_MS;
    this.staleWaitTimeoutMs = options.staleWaitTimeoutMs ?? DEFAULT_STALE_WAIT_TIMEOUT_MS;
    this.now = options.now ?? (() => Date.now());
  }

  private getStaleSnapshot(): CacheResult<T> | null {
    if (!this.entry) return null;
    if (this.now() - this.entry.fetchedAt > this.maxStaleMs) return null;
    return {
      value: this.entry.value,
      fetchedAt: new Date(this.entry.fetchedAt).toISOString(),
      stale: true,
    };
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
    const effectiveTtl =
      options.maxAgeMs !== undefined ? Math.min(this.ttlMs, options.maxAgeMs) : this.ttlMs;
    if (!options.forceRefresh && this.entry && this.now() - this.entry.fetchedAt < effectiveTtl) {
      return {
        value: this.entry.value,
        fetchedAt: new Date(this.entry.fetchedAt).toISOString(),
        stale: false,
      };
    }

    // Sau khi nguồn vừa lỗi, trả ngay số cũ trong khoảng backoff để tránh từng request đều chờ timeout
    if (this.lastErrorAt !== null && this.now() - this.lastErrorAt < this.errorBackoffMs) {
      const stale = this.getStaleSnapshot();
      if (stale) return stale;
    }

    if (!this.inflight) {
      this.inflightStartedAt = this.now();
      this.inflight = (async () => {
        try {
          const value = await loader();
          const fetchedAt = this.now();
          this.entry = { value, fetchedAt };
          this.lastErrorAt = null;
          return { value, fetchedAt: new Date(fetchedAt).toISOString(), stale: false };
        } catch (error) {
          this.lastErrorAt = this.now();
          const stale = this.getStaleSnapshot();
          if (stale) return stale;
          throw error;
        } finally {
          this.inflight = null;
          this.inflightStartedAt = null;
        }
      })();
      // Ngăn UnhandledPromiseRejection nếu caller đã bỏ về số cũ sớm trước khi tác vụ nền lỗi
      this.inflight.catch(() => {});
    }

    const stale = this.getStaleSnapshot();
    if (!stale) return this.inflight;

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

      this.inflight!.then(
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
