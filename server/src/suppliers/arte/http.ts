import type { CookieJar } from 'tough-cookie';
import { Agent } from 'undici';
import { ArteError } from './utils.ts';

// Kết nối TCP tới ARTE đôi khi chậm hơn mặc định 10s của Undici nên dùng dispatcher riêng
const ARTE_DISPATCHER = new Agent({ connect: { timeout: 30000 } });

export type FetchInitWithDispatcher = Omit<RequestInit, 'dispatcher'> & {
  dispatcher?: unknown;
};

export type FetchLike = (url: string, init?: FetchInitWithDispatcher) => Promise<Response>;

export interface FetchWithCookiesOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  followRedirects?: boolean;
  dispatcher?: unknown;
}

export async function fetchWithCookies(
  fetchFn: FetchLike,
  cookieJar: CookieJar,
  url: string,
  options: FetchWithCookiesOptions = {},
  maxRedirects = 5
): Promise<Response> {
  let currentUrl = url;
  let currentOptions: FetchWithCookiesOptions = {
    ...options,
    headers: options.headers ? { ...options.headers } : undefined,
  };

  for (let redirectCount = 0; redirectCount <= maxRedirects; redirectCount++) {
    const headers = new Headers(currentOptions.headers || {});
    const cookieString = await cookieJar.getCookieString(currentUrl);
    if (cookieString) {
      headers.set('Cookie', cookieString);
    }

    const controller = new AbortController();
    const timeoutMs = currentOptions.timeoutMs || 30000;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    let response: Response;
    try {
      response = await fetchFn(currentUrl, {
        ...currentOptions,
        headers,
        signal: currentOptions.signal || controller.signal,
        redirect: 'manual',
        dispatcher: currentOptions.dispatcher || ARTE_DISPATCHER,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ArteError(
          'Yêu cầu tới hệ thống ARTE đã quá thời gian phản hồi (timeout)',
          'TIMEOUT',
          504
        );
      }
      throw new ArteError('Không thể kết nối tới hệ thống ARTE', 'UPSTREAM_NETWORK_ERROR', 503);
    } finally {
      clearTimeout(timeoutId);
    }

    let setCookies: string[] = [];
    if (typeof response.headers?.getSetCookie === 'function') {
      setCookies = response.headers.getSetCookie();
    } else {
      const singleCookie = response.headers?.get?.('set-cookie');
      if (singleCookie) setCookies = [singleCookie];
    }

    for (const cookieStr of setCookies) {
      if (!cookieStr) continue;
      try {
        await cookieJar.setCookie(cookieStr, currentUrl);
      } catch {
        // Bỏ qua cookie sai cú pháp từ upstream
      }
    }

    const isRedirect = [301, 302, 303, 307, 308].includes(response.status);
    const location = response.headers?.get?.('location');
    if (isRedirect && location && options.followRedirects !== false) {
      if (redirectCount >= maxRedirects) {
        throw new ArteError(
          'Quá nhiều lượt chuyển hướng từ hệ thống ARTE',
          'TOO_MANY_REDIRECTS',
          502
        );
      }
      currentUrl = new URL(location, currentUrl).href;
      if (
        response.status === 303 ||
        (response.status === 302 && currentOptions.method === 'POST')
      ) {
        const nextHeaders = currentOptions.headers ? { ...currentOptions.headers } : undefined;
        if (nextHeaders) delete nextHeaders['Content-Type'];
        currentOptions = {
          ...currentOptions,
          headers: nextHeaders,
          method: 'GET',
          body: undefined,
        };
      }
      continue;
    }

    return response;
  }

  throw new ArteError('Quá nhiều lượt chuyển hướng từ hệ thống ARTE', 'TOO_MANY_REDIRECTS', 502);
}
