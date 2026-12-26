export class ArteError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code = 'UPSTREAM_ERROR', status = 503) {
    super(message);
    this.name = 'ArteError';
    this.code = code;
    this.status = status;
  }
}

export function isRetryableSessionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as { status?: unknown; code?: unknown };
  return (
    candidate.status === 419 ||
    candidate.code === 'SESSION_EXPIRED' ||
    candidate.code === 'UPSTREAM_NETWORK_ERROR' ||
    candidate.code === 'TIMEOUT'
  );
}

export function validateReference(ref: unknown): string | null {
  if (typeof ref !== 'string') return null;
  const trimmed = ref.trim();
  if (trimmed.length < 1 || trimmed.length > 40) return null;
  if (!/^[a-zA-Z0-9.\-_/ ]+$/.test(trimmed)) return null;
  return trimmed;
}

export function validateBatch(batch: unknown): string | null {
  if (typeof batch !== 'string') return null;
  const trimmed = batch.trim();
  if (trimmed.length < 1 || trimmed.length > 60) return null;
  if (!/^[a-zA-Z0-9.\-_/]+$/.test(trimmed)) return null;
  return trimmed;
}

export function validateAmount(amount: unknown): number | null {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0 || num > 100000) return null;
  return num;
}

const ALLOWED_IMAGE_HOSTS = new Set([
  'arte-international.com',
  'www.arte-international.com',
  'edge.arte-international.com',
]);

export function sanitizeImageUrl(url: unknown): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return undefined;
    if (ALLOWED_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) {
      return parsed.href;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class BoundedCache<T = unknown> {
  private readonly maxSize: number;
  private readonly ttlMs: number;
  private readonly cache = new Map<string, CacheEntry<T>>();

  constructor(maxSize = 300, ttlMs = 5 * 60 * 1000) {
    this.maxSize = maxSize;
    this.ttlMs = ttlMs;
  }

  get(key: string): T | undefined {
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: T, customTtlMs?: number): void {
    if (this.cache.size >= this.maxSize) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) this.cache.delete(firstKey);
    }
    const ttl = customTtlMs ?? this.ttlMs;
    this.cache.set(key, {
      value,
      expiresAt: Date.now() + ttl,
    });
  }

  delete(key: string): void {
    this.cache.delete(key);
  }

  clear(): void {
    this.cache.clear();
  }
}

export interface QueueRunOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

interface QueueItem<T> {
  fn: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
  cancelled: boolean;
  cleanup: () => void;
}

export class ConcurrencyQueue {
  private readonly maxConcurrency: number;
  private readonly maxQueueSize: number;
  private readonly queueWaitTimeoutMs: number;
  private running = 0;
  private readonly queue: QueueItem<unknown>[] = [];

  constructor(maxConcurrency = 2, maxQueueSize = 50, queueWaitTimeoutMs = 15000) {
    this.maxConcurrency = maxConcurrency;
    this.maxQueueSize = maxQueueSize;
    this.queueWaitTimeoutMs = queueWaitTimeoutMs;
  }

  run<T>(fn: () => Promise<T>, options: QueueRunOptions = {}): Promise<T> {
    if (this.queue.length >= this.maxQueueSize) {
      return Promise.reject(
        new ArteError(
          'Hàng đợi xử lý ARTE đã đầy, vui lòng thử lại sau giây lát',
          'QUEUE_FULL',
          429
        )
      );
    }

    const signal = options.signal;
    if (signal?.aborted) {
      return Promise.reject(new ArteError('Yêu cầu đã bị hủy', 'CLIENT_ABORTED', 499));
    }

    return new Promise<T>((resolve, reject) => {
      let waitTimer: ReturnType<typeof setTimeout> | null = null;
      let abortHandler: (() => void) | null = null;

      const cleanup = (): void => {
        if (waitTimer) {
          clearTimeout(waitTimer);
          waitTimer = null;
        }
        if (signal && abortHandler) {
          signal.removeEventListener('abort', abortHandler);
          abortHandler = null;
        }
      };

      const item: QueueItem<T> = {
        fn,
        resolve,
        reject,
        cancelled: false,
        cleanup,
      };

      const effectiveTimeout = options.timeoutMs ?? this.queueWaitTimeoutMs;
      if (effectiveTimeout > 0 && Number.isFinite(effectiveTimeout)) {
        waitTimer = setTimeout(() => {
          item.cancelled = true;
          const idx = this.queue.indexOf(item as QueueItem<unknown>);
          if (idx !== -1) this.queue.splice(idx, 1);
          cleanup();
          reject(
            new ArteError(
              'Yêu cầu ARTE chờ trong hàng đợi quá thời gian xử lý',
              'QUEUE_TIMEOUT',
              504
            )
          );
        }, effectiveTimeout);
      }

      if (signal) {
        abortHandler = () => {
          item.cancelled = true;
          const idx = this.queue.indexOf(item as QueueItem<unknown>);
          if (idx !== -1) this.queue.splice(idx, 1);
          cleanup();
          reject(new ArteError('Yêu cầu đã bị hủy', 'CLIENT_ABORTED', 499));
        };
        signal.addEventListener('abort', abortHandler, { once: true });
      }

      this.queue.push(item as QueueItem<unknown>);
      this._process();
    });
  }

  private _process(): void {
    if (this.running >= this.maxConcurrency || this.queue.length === 0) return;

    const item = this.queue.shift();
    if (!item) return;

    if (item.cancelled) {
      this._process();
      return;
    }

    item.cleanup();
    this.running++;

    item
      .fn()
      .then(item.resolve, item.reject)
      .finally(() => {
        this.running--;
        this._process();
      });
  }
}
