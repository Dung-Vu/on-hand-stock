import { CookieJar } from 'tough-cookie';
import { Agent } from 'undici';
import type { FetchLike } from '../arte/http.ts';
import { BoundedCache, ConcurrencyQueue } from '../arte/utils.ts';
import { performGimmerstaLogin } from './auth.ts';
import {
  GimmerstaError,
  parseLookup,
  parseProduct,
  type GimmerstaStockResult,
} from './parser.ts';

export { GimmerstaError, parseLookup, parseProduct };

const ORIGIN = 'https://partner.gimmersta.com';
const dispatcher = new Agent({ connect: { timeout: 20000 } });

export interface GimmerstaServiceOptions {
  email?: string;
  password?: string;
  fetchFn?: FetchLike;
}

export class GimmerstaService {
  readonly email: string | undefined;
  readonly password: string | undefined;
  readonly fetchFn: FetchLike;
  private jar: CookieJar;
  private readonly queue: ConcurrencyQueue;
  private readonly cache: BoundedCache<GimmerstaStockResult>;
  private loginPromise: Promise<void> | null = null;
  private loggedIn = false;

  constructor(options: GimmerstaServiceOptions = {}) {
    this.email = options.email;
    this.password = options.password;
    this.fetchFn = options.fetchFn ?? (globalThis.fetch as FetchLike);
    this.jar = new CookieJar();
    this.queue = new ConcurrencyQueue(2, 30, 15000);
    this.cache = new BoundedCache<GimmerstaStockResult>(200, 60000);
  }

  isConfigured(): boolean {
    return Boolean(this.email && this.password);
  }

  async request(
    path: string,
    options: { method?: string; body?: string; headers?: Record<string, string> } = {}
  ): Promise<{ response: Response; url: string }> {
    let url = new URL(path, ORIGIN);
    for (let count = 0; count < 5; count++) {
      if (url.origin !== ORIGIN) {
        throw new GimmerstaError('Chuyển hướng ngoài Gimmersta', 'UPSTREAM_ERROR', 502);
      }
      const headers = new Headers(options.headers || {});
      const cookie = await this.jar.getCookieString(url.href);
      if (cookie) headers.set('Cookie', cookie);

      let response: Response;
      try {
        response = await this.fetchFn(url.href, {
          method: options.method || 'GET',
          body: options.body,
          headers,
          redirect: 'manual',
          dispatcher,
          signal: AbortSignal.timeout(30000),
        });
      } catch {
        throw new GimmerstaError('Không thể kết nối tới Gimmersta', 'UPSTREAM_NETWORK_ERROR', 503);
      }

      for (const value of response.headers.getSetCookie?.() || []) {
        await this.jar.setCookie(value, url.href);
      }

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location');
        if (!location) {
          throw new GimmerstaError('Chuyển hướng không hợp lệ', 'UPSTREAM_ERROR', 502);
        }
        url = new URL(location, url);
        if (options.method === 'POST') return { response, url: url.href };
        continue;
      }
      return { response, url: url.href };
    }
    throw new GimmerstaError('Gimmersta chuyển hướng quá nhiều lần', 'UPSTREAM_ERROR', 502);
  }

  async login(): Promise<void> {
    if (!this.email || !this.password) {
      throw new GimmerstaError('Thiếu cấu hình Gimmersta', 'CONFIG_MISSING', 503);
    }
    if (this.loginPromise) return this.loginPromise;

    const email = this.email;
    const password = this.password;
    this.loginPromise = (async () => {
      this.jar = new CookieJar();
      await performGimmerstaLogin(ORIGIN, email, password, (path, opts) =>
        this.request(path, opts)
      );
      this.loggedIn = true;
    })();

    try {
      await this.loginPromise;
    } finally {
      this.loginPromise = null;
    }
  }

  async lookup(input: unknown): Promise<GimmerstaStockResult> {
    const parsed = parseLookup(input);
    if (!parsed) {
      throw new GimmerstaError('Mã hoặc link sản phẩm không hợp lệ', 'INVALID_INPUT', 400);
    }

    const key = 'id' in parsed ? `id:${parsed.id}` : `article:${parsed.article.toLowerCase()}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    return this.queue.run(async () => {
      const existing = this.cache.get(key);
      if (existing) return existing;
      if (!this.loggedIn) await this.login();

      const path =
        'id' in parsed
          ? `/products/${parsed.id}`
          : `/products?no=${encodeURIComponent(parsed.article)}&wallpapers=true&customWallMurals=true`;

      let { response, url } = await this.request(path);
      if (
        new URL(url).pathname === '/login' ||
        response.status === 401 ||
        response.status === 419
      ) {
        this.loggedIn = false;
        await this.login();
        ({ response, url } = await this.request(path));
      }

      if (new URL(url).pathname === '/login') {
        throw new GimmerstaError('Phiên Gimmersta hết hạn', 'AUTHENTICATION_FAILED', 503);
      }
      if (response.status === 404) {
        throw new GimmerstaError('Không tìm thấy sản phẩm', 'PRODUCT_NOT_FOUND', 404);
      }
      if (!response.ok) {
        throw new GimmerstaError('Gimmersta tạm thời không phản hồi', 'UPSTREAM_ERROR', 503);
      }

      // Trang danh sách tìm kiếm không phải trang chi tiết, không lấy đại kết quả đầu tiên
      if (!/^\/products\/\d+$/.test(new URL(url).pathname)) {
        throw new GimmerstaError('Không tìm thấy đúng mã sản phẩm', 'PRODUCT_NOT_FOUND', 404);
      }

      const expectedArticle = 'article' in parsed ? parsed.article : undefined;
      const data = parseProduct(await response.text(), url, expectedArticle);
      this.cache.set(key, data);
      return data;
    });
  }
}
