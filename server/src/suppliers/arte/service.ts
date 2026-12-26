import * as cheerio from 'cheerio';
import type { CheerioAPI } from 'cheerio';
import { CookieJar } from 'tough-cookie';
import { fetchWithCookies, type FetchLike } from './http.ts';
import {
  STOCK_FORM_WIRE_NAME,
  classifyAvailability,
  extractBatchesAndProduct,
  extractProductName,
  extractStockFormSnapshot,
  isLoginPage,
  parseLivewireStateFromHtml,
  throwIfStockMaintenance,
  type LivewireState,
  type ParsedBatchesAndProduct,
} from './parser.ts';
import {
  ArteError,
  BoundedCache,
  ConcurrencyQueue,
  isRetryableSessionError,
  sanitizeImageUrl,
  validateAmount,
  validateBatch,
  validateReference,
  type QueueRunOptions,
} from './utils.ts';

export {
  ArteError,
  BoundedCache,
  ConcurrencyQueue,
  STOCK_FORM_WIRE_NAME,
  fetchWithCookies,
  sanitizeImageUrl,
  validateAmount,
  validateBatch,
  validateReference,
};

export interface ArteBatchesResult {
  reference: string;
  batches: string[];
  productName: string | undefined;
  imageUrl: string | undefined;
  checkedAt: string;
}

export interface ArteStockCheckResult {
  reference: string;
  batch: string;
  amount: number;
  productName: string;
  imageUrl: string | undefined;
  available: boolean;
  message: string;
  checkedAt: string;
}

export interface ArteServiceOptions {
  email?: string;
  password?: string;
  fetchFn?: FetchLike;
  cookieJar?: CookieJar;
  timeoutMs?: number;
  maxConcurrency?: number;
  maxQueueSize?: number;
  queueWaitTimeoutMs?: number;
  stockPageUrl?: string;
  loginPageUrl?: string;
  loginPostUrl?: string;
}

export class ArteService {
  readonly email: string | undefined;
  readonly password: string | undefined;
  readonly fetchFn: FetchLike;
  readonly cookieJar: CookieJar;
  readonly timeoutMs: number;
  readonly queue: ConcurrencyQueue;
  private loginMutex: Promise<void> | null = null;
  readonly batchesCache: BoundedCache<ArteBatchesResult>;
  readonly stockCheckCache: BoundedCache<ArteStockCheckResult>;
  readonly stockPageUrl: string;
  readonly loginPageUrl: string;
  readonly loginPostUrl: string;

  constructor(options: ArteServiceOptions = {}) {
    this.email = options.email;
    this.password = options.password;
    this.fetchFn = options.fetchFn ?? (globalThis.fetch as FetchLike);
    this.cookieJar = options.cookieJar ?? new CookieJar();
    this.timeoutMs = options.timeoutMs ?? 30000;
    this.queue = new ConcurrencyQueue(
      options.maxConcurrency ?? 2,
      options.maxQueueSize ?? 50,
      options.queueWaitTimeoutMs ?? 15000
    );
    this.batchesCache = new BoundedCache<ArteBatchesResult>(300, 10 * 60 * 1000);
    this.stockCheckCache = new BoundedCache<ArteStockCheckResult>(500, 2 * 60 * 1000);
    this.stockPageUrl =
      options.stockPageUrl ??
      'https://www.arte-international.com/en/professional-area/check-our-stock';
    this.loginPageUrl =
      options.loginPageUrl ?? 'https://account.arte-international.com/en/login?service=front';
    this.loginPostUrl = options.loginPostUrl ?? 'https://account.arte-international.com/en/login';
  }

  isConfigured(): boolean {
    return Boolean(this.email && this.password);
  }

  _getConfig(): { email: string; password: string } {
    if (!this.email || !this.password) {
      throw new ArteError(
        'Hệ thống chưa được cấu hình tài khoản ARTE (ARTE_EMAIL/ARTE_PASSWORD)',
        'ARTE_CONFIG_MISSING',
        503
      );
    }
    return { email: this.email, password: this.password };
  }

  _isLoginPage(html: string): boolean {
    return isLoginPage(html);
  }

  _extractStockFormSnapshot(htmlOrCheerio: string | CheerioAPI): string {
    return extractStockFormSnapshot(htmlOrCheerio);
  }

  _parseLivewireStateFromHtml(html: string): LivewireState {
    return parseLivewireStateFromHtml(html, this.stockPageUrl);
  }

  _extractBatchesAndProduct(html: string, reference?: string): ParsedBatchesAndProduct {
    return extractBatchesAndProduct(html, reference);
  }

  _extractProductName($: CheerioAPI, html: string, reference?: string): string | undefined {
    return extractProductName($, html, reference);
  }

  async _ensureAuthenticated(forceReauth = false): Promise<void> {
    if (this.loginMutex) return this.loginMutex;

    this.loginMutex = (async () => {
      try {
        if (!forceReauth) {
          const checkRes = await fetchWithCookies(this.fetchFn, this.cookieJar, this.stockPageUrl, {
            method: 'GET',
            timeoutMs: this.timeoutMs,
            followRedirects: false,
          });

          const isRedirectToLogin =
            [301, 302, 303, 307, 308].includes(checkRes.status) &&
            checkRes.headers.get('location')?.includes('login');

          if (checkRes.status === 200 && !isRedirectToLogin) {
            const html = await checkRes.text();
            if (!this._isLoginPage(html)) {
              try {
                this._extractStockFormSnapshot(html);
                return;
              } catch {
                // Thiếu form kiểm kho nên cần đăng nhập lại
              }
            }
          }
        }

        await this._performLogin();
      } finally {
        this.loginMutex = null;
      }
    })();

    return this.loginMutex;
  }

  async _performLogin(): Promise<void> {
    const { email, password } = this._getConfig();

    const loginPageRes = await fetchWithCookies(this.fetchFn, this.cookieJar, this.loginPageUrl, {
      method: 'GET',
      timeoutMs: this.timeoutMs,
    });

    if (!loginPageRes.ok) {
      throw new ArteError(
        'Không thể truy cập trang đăng nhập ARTE',
        'UPSTREAM_LOGIN_UNAVAILABLE',
        503
      );
    }

    const loginHtml = await loginPageRes.text();
    const $ = cheerio.load(loginHtml);
    const rawToken = $('input[name="_token"]').val();
    const csrfToken =
      (typeof rawToken === 'string' ? rawToken : undefined) ||
      $('meta[name="csrf-token"]').attr('content');

    if (!csrfToken) {
      throw new ArteError(
        'Không tìm thấy CSRF token trên trang đăng nhập ARTE',
        'UPSTREAM_TOKEN_MISSING',
        502
      );
    }

    const params = new URLSearchParams({
      _token: csrfToken,
      email,
      password,
      remember: '1',
    });

    const loginRes = await fetchWithCookies(this.fetchFn, this.cookieJar, this.loginPostUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Referer: this.loginPageUrl,
      },
      body: params.toString(),
      timeoutMs: this.timeoutMs,
      followRedirects: false,
    });

    const authFailedMsg =
      'Đăng nhập ARTE không thành công. Vui lòng kiểm tra lại cấu hình tài khoản.';

    if (loginRes.status === 200) {
      const respHtml = await loginRes.text();
      if (this._isLoginPage(respHtml)) {
        throw new ArteError(authFailedMsg, 'AUTHENTICATION_FAILED', 503);
      }
    } else if (loginRes.status >= 400) {
      throw new ArteError(authFailedMsg, 'AUTHENTICATION_FAILED', 503);
    }

    const stockPageRes = await fetchWithCookies(this.fetchFn, this.cookieJar, this.stockPageUrl, {
      method: 'GET',
      timeoutMs: this.timeoutMs,
      followRedirects: true,
    });

    if (!stockPageRes.ok) {
      throw new ArteError(authFailedMsg, 'AUTHENTICATION_FAILED', 503);
    }

    const stockHtml = await stockPageRes.text();
    if (this._isLoginPage(stockHtml)) {
      throw new ArteError(authFailedMsg, 'AUTHENTICATION_FAILED', 503);
    }

    try {
      this._extractStockFormSnapshot(stockHtml);
    } catch {
      throw new ArteError(authFailedMsg, 'AUTHENTICATION_FAILED', 503);
    }
  }

  async _getInitialStockPageState(): Promise<LivewireState> {
    // Dùng luôn lượt tải trang kiểm kho để kiểm tra phiên, tránh gọi thừa hai lần ở đường nóng
    const pageRes = await fetchWithCookies(this.fetchFn, this.cookieJar, this.stockPageUrl, {
      method: 'GET',
      timeoutMs: this.timeoutMs,
      followRedirects: false,
    });

    const html = await pageRes.text();
    const redirectedToLogin =
      [301, 302, 303, 307, 308].includes(pageRes.status) &&
      pageRes.headers.get('location')?.includes('login');

    if (redirectedToLogin || this._isLoginPage(html)) {
      await this._ensureAuthenticated(true);
      const retryRes = await fetchWithCookies(this.fetchFn, this.cookieJar, this.stockPageUrl, {
        method: 'GET',
        timeoutMs: this.timeoutMs,
        followRedirects: true,
      });
      const retryHtml = await retryRes.text();
      if (this._isLoginPage(retryHtml)) {
        throw new ArteError('Phiên đăng nhập ARTE hết hạn', 'SESSION_EXPIRED', 503);
      }
      return this._parseLivewireStateFromHtml(retryHtml);
    }

    return this._parseLivewireStateFromHtml(html);
  }

  async _postLivewireUpdate(
    updateUrl: string,
    token: string,
    snapshot: string,
    updates: Record<string, unknown>
  ): Promise<{ snapshot: string; html: string }> {
    const payload = {
      _token: token,
      components: [
        {
          snapshot,
          updates,
          calls: [{ method: '$commit', params: [], metadata: { type: 'model.live' } }],
        },
      ],
    };

    const res = await fetchWithCookies(this.fetchFn, this.cookieJar, updateUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-TOKEN': token,
        'X-Livewire': 'true',
        Referer: this.stockPageUrl,
      },
      body: JSON.stringify(payload),
      timeoutMs: this.timeoutMs,
    });

    if (res.status === 419 || res.status === 401) {
      throw new ArteError('Phiên làm việc Livewire đã hết hạn', 'SESSION_EXPIRED', 419);
    }

    if (!res.ok) {
      throw new ArteError(
        `Lỗi cập nhật Livewire từ ARTE: HTTP ${res.status}`,
        'UPSTREAM_UPDATE_ERROR',
        503
      );
    }

    const data = (await res.json()) as {
      components?: Array<{ snapshot?: string; effects?: { html?: string } }>;
    };
    const component = data?.components?.[0];
    if (!component || !component.snapshot) {
      throw new ArteError(
        'Phản hồi Livewire không hợp lệ từ ARTE',
        'INVALID_UPSTREAM_RESPONSE',
        502
      );
    }

    const html = component.effects?.html || '';
    throwIfStockMaintenance(cheerio.load(html).root());
    return { snapshot: component.snapshot, html };
  }

  async _lookupBatchesInternal(reference: string, forceReauth = false): Promise<ArteBatchesResult> {
    if (forceReauth) {
      await this._ensureAuthenticated(true);
    }
    const state = await this._getInitialStockPageState();
    const res = await this._postLivewireUpdate(state.updateUrl, state.token, state.snapshot, {
      code: reference,
    });

    const parsed = this._extractBatchesAndProduct(res.html, reference);
    return {
      reference,
      batches: parsed.batches,
      productName: parsed.productName,
      imageUrl: parsed.imageUrl,
      checkedAt: new Date().toISOString(),
    };
  }

  async getBatches(rawReference: unknown, options: QueueRunOptions = {}): Promise<ArteBatchesResult> {
    const reference = validateReference(rawReference);
    if (!reference) {
      throw new ArteError(
        'Mã sản phẩm không hợp lệ (chỉ chấp nhận chữ cái, số, dấu chấm, gạch ngang, gạch chéo, tối đa 40 ký tự)',
        'INVALID_REFERENCE',
        400
      );
    }

    const cached = this.batchesCache.get(reference);
    if (cached) return cached;

    return this.queue.run(async () => {
      const cachedInside = this.batchesCache.get(reference);
      if (cachedInside) return cachedInside;

      let result: ArteBatchesResult;
      try {
        result = await this._lookupBatchesInternal(reference, false);
      } catch (err) {
        if (isRetryableSessionError(err)) {
          result = await this._lookupBatchesInternal(reference, true);
        } else {
          throw err;
        }
      }

      if (result.batches.length === 0) {
        throw new ArteError(
          `Không tìm thấy lô hàng nào cho mã sản phẩm "${reference}" trên ARTE`,
          'PRODUCT_NOT_FOUND',
          404
        );
      }

      this.batchesCache.set(reference, result);
      return result;
    }, options);
  }

  async checkStock(
    rawReference: unknown,
    rawBatch: unknown,
    rawAmount: unknown,
    options: QueueRunOptions = {}
  ): Promise<ArteStockCheckResult> {
    const reference = validateReference(rawReference);
    if (!reference) {
      throw new ArteError('Mã sản phẩm không hợp lệ', 'INVALID_REFERENCE', 400);
    }
    const batch =
      rawBatch === undefined || rawBatch === null || rawBatch === '' ? '' : validateBatch(rawBatch);
    if (batch === null) {
      throw new ArteError('Lô hàng không hợp lệ', 'INVALID_BATCH', 400);
    }
    const amount = validateAmount(rawAmount);
    if (amount === null) {
      throw new ArteError(
        'Số lượng phải là số lớn hơn 0 và nhỏ hơn hoặc bằng 100,000',
        'INVALID_AMOUNT',
        400
      );
    }

    const cacheKey = `${reference}:${batch}:${amount}`;
    const cached = this.stockCheckCache.get(cacheKey);
    if (cached) return cached;

    return this.queue.run(async () => {
      const cachedInside = this.stockCheckCache.get(cacheKey);
      if (cachedInside) return cachedInside;

      const executeFreshChain = async (forceReauth = false): Promise<ArteStockCheckResult> => {
        if (forceReauth) {
          await this._ensureAuthenticated(true);
        }

        const initial = await this._getInitialStockPageState();
        const codeRes = await this._postLivewireUpdate(
          initial.updateUrl,
          initial.token,
          initial.snapshot,
          { code: reference }
        );

        const codeParsed = this._extractBatchesAndProduct(codeRes.html, reference);
        if (batch && !codeParsed.batches.includes(batch)) {
          throw new ArteError('Lô hàng không hợp lệ cho mã sản phẩm đã chọn', 'INVALID_BATCH', 400);
        }

        // Bỏ qua bước chọn lô khi tra theo toàn bộ mã sản phẩm
        const batchRes = batch
          ? await this._postLivewireUpdate(initial.updateUrl, initial.token, codeRes.snapshot, {
              batch,
            })
          : codeRes;

        const amountRes = await this._postLivewireUpdate(
          initial.updateUrl,
          initial.token,
          batchRes.snapshot,
          { amount }
        );

        const { available, message } = classifyAvailability(amountRes.html);
        const finalParsed = this._extractBatchesAndProduct(amountRes.html, reference);

        return {
          reference,
          batch,
          amount,
          productName: finalParsed.productName || codeParsed.productName || `${reference}`,
          imageUrl: finalParsed.imageUrl || codeParsed.imageUrl,
          available,
          message,
          checkedAt: new Date().toISOString(),
        };
      };

      let result: ArteStockCheckResult;
      try {
        result = await executeFreshChain(false);
      } catch (err) {
        if (isRetryableSessionError(err)) {
          result = await executeFreshChain(true);
        } else {
          throw err;
        }
      }

      this.stockCheckCache.set(cacheKey, result);
      return result;
    }, options);
  }
}
