import type { OdooEnvConfig } from '../env.ts';

export type OdooErrorCode =
  | 'ODOO_RATE_LIMIT'
  | 'ODOO_TIMEOUT'
  | 'ODOO_NETWORK_ERROR'
  | 'ODOO_HTTP_ERROR'
  | 'ODOO_RPC_ERROR';

export class OdooError extends Error {
  readonly code: OdooErrorCode;
  readonly status: number | undefined;
  readonly retryable: boolean;

  constructor(
    message: string,
    code: OdooErrorCode,
    options: { status?: number; retryable?: boolean } = {}
  ) {
    super(message);
    this.name = 'OdooError';
    this.code = code;
    this.status = options.status;
    this.retryable = options.retryable ?? false;
  }
}

export interface SearchReadOptions {
  fields?: string[];
  order?: string;
  limit?: number;
  offset?: number;
  context?: Record<string, unknown>;
}

export interface OdooClient {
  searchRead<T = Record<string, unknown>>(
    model: string,
    domain: unknown[],
    options?: SearchReadOptions
  ): Promise<T[]>;
}

export interface OdooClientDeps {
  fetchFn?: typeof globalThis.fetch;
  timeoutMs?: number;
  retryDelayMs?: number;
}

const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_RETRY_DELAY_MS = 500;
const RATE_LIMIT_PATTERN = /429|rate limit exceeded|unusually high number of requests/i;

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise(resolve => setTimeout(resolve, ms));
}

function isAbortLike(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === 'AbortError' || error.name === 'TimeoutError';
}

function createAbortError(): Error {
  const err = new Error('Request timeout');
  err.name = 'AbortError';
  return err;
}

function raceAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(createAbortError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(createAbortError());
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      value => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      err => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

export function createOdooClient(config: OdooEnvConfig, deps: OdooClientDeps = {}): OdooClient {
  const fetchFn = deps.fetchFn ?? globalThis.fetch;
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retryDelayMs = deps.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
  let requestId = 1;

  async function callOnce<T>(
    model: string,
    domain: unknown[],
    options: SearchReadOptions
  ): Promise<T[]> {
    const kwargs: Record<string, unknown> = {};
    if (options.fields) kwargs.fields = options.fields;
    if (options.order) kwargs.order = options.order;
    if (options.limit !== undefined) kwargs.limit = options.limit;
    if (options.offset !== undefined) kwargs.offset = options.offset;
    if (options.context) kwargs.context = options.context;

    const payload = {
      jsonrpc: '2.0',
      method: 'call',
      params: {
        service: 'object',
        method: 'execute_kw',
        args: [
          config.database,
          config.userId,
          config.apiKey,
          model,
          'search_read',
          [domain],
          kwargs,
        ],
      },
      id: requestId++,
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    // Giữ bộ đếm timeout suốt cả lúc gửi request lẫn đọc body để tránh treo khi stream dừng giữa chừng
    try {
      const response = await raceAbort(
        fetchFn(config.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        }),
        controller.signal
      );

      if (!response.ok) {
        const bodyText = await raceAbort(response.text(), controller.signal).catch(err => {
          if (isAbortLike(err)) throw err;
          return '';
        });
        const isRateLimit = response.status === 429 || RATE_LIMIT_PATTERN.test(bodyText);
        const isServerError = response.status >= 500;
        throw new OdooError(
          `Odoo HTTP ${response.status} (${model}): ${bodyText.slice(0, 200)}`,
          isRateLimit ? 'ODOO_RATE_LIMIT' : 'ODOO_HTTP_ERROR',
          { status: response.status, retryable: isRateLimit || isServerError }
        );
      }

      const body = (await raceAbort(response.json(), controller.signal)) as {
        result?: T[];
        error?: { message?: string; data?: { message?: string } };
      };

      if (body.error) {
        const message = body.error.data?.message || body.error.message || 'Odoo RPC error';
        const isRateLimit = RATE_LIMIT_PATTERN.test(message);
        throw new OdooError(
          `Odoo RPC lỗi (${model}): ${message}`,
          isRateLimit ? 'ODOO_RATE_LIMIT' : 'ODOO_RPC_ERROR',
          { retryable: isRateLimit }
        );
      }

      return Array.isArray(body.result) ? body.result : [];
    } catch (error) {
      if (error instanceof OdooError) throw error;
      if (isAbortLike(error)) {
        throw new OdooError(`Odoo timeout sau ${timeoutMs}ms (${model})`, 'ODOO_TIMEOUT', {
          retryable: true,
        });
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new OdooError(`Lỗi mạng khi gọi Odoo (${model}): ${message}`, 'ODOO_NETWORK_ERROR', {
        retryable: true,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async searchRead<T = Record<string, unknown>>(
      model: string,
      domain: unknown[],
      options: SearchReadOptions = {}
    ): Promise<T[]> {
      // Thử lại đúng 1 lần cho lỗi tạm thời để giảm tác động nghẽn mạng mà không gây bão request
      for (let attempt = 0; attempt <= 1; attempt++) {
        try {
          return await callOnce<T>(model, domain, options);
        } catch (error) {
          if (attempt === 0 && error instanceof OdooError && error.retryable) {
            await sleep(retryDelayMs);
            continue;
          }
          throw error;
        }
      }
      return [];
    },
  };
}
