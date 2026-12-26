import type { ApiError, CatalogResponse } from '@shared/catalog';

const CATALOG_TIMEOUT_MS = 30_000;
const SUPPLIER_TIMEOUT_MS = 70_000;

export class RequestError extends Error {
  readonly code: string;
  readonly status?: number;

  constructor(message: string, code: string, status?: number) {
    super(message);
    this.name = 'RequestError';
    this.code = code;
    this.status = status;
  }
}

export interface ArteBatchesData {
  reference: string;
  batches: string[];
  productName?: string;
  imageUrl?: string;
  checkedAt?: string;
}

export interface ArteCheckData {
  reference: string;
  batch: string;
  amount: number;
  productName?: string;
  imageUrl?: string;
  available: boolean;
  message: string;
  checkedAt: string;
}

export interface GimmerstaBatch {
  batch: string;
  rolls: number | null;
}

export interface GimmerstaStockData {
  article: string;
  name: string;
  collection?: string;
  imageUrl?: string;
  status: 'in_stock' | 'on_demand';
  rolls?: number;
  batches?: GimmerstaBatch[];
  productionMessage?: string;
  productUrl: string;
}

const ARTE_MESSAGES: Record<string, string> = {
  INVALID_REFERENCE: 'Mã chưa đúng: chỉ gồm chữ, số, dấu chấm, gạch ngang và không quá 40 ký tự.',
  INVALID_BATCH: 'Lô đã chọn không thuộc mã này.',
  INVALID_AMOUNT: 'Số lượng phải lớn hơn 0 và không quá 100.000.',
  INVALID_INPUT: 'Thông tin nhập chưa đúng, xem lại giúp nhé.',
  PRODUCT_NOT_FOUND: 'Không thấy mã này trên ARTE.',
  AUTHENTICATION_FAILED: 'ARTE không cho đăng nhập nên chưa tra được. Báo quản trị giúp nhé.',
  SESSION_EXPIRED: 'Phiên tra ARTE vừa hết hạn, bấm thử lại là được.',
  UPSTREAM_MAINTENANCE: 'ARTE đang bảo trì nên chưa tra được, không phải hết hàng.',
  UPSTREAM_ENDPOINT_MISSING: 'Trang tra tồn của ARTE vừa thay đổi. Báo quản trị giúp nhé.',
  RATE_LIMITED: 'Tra hơi nhiều lần liền nhau, chờ một phút rồi thử lại.',
  QUEUE_FULL: 'Nhiều người đang tra ARTE cùng lúc, chờ một lát rồi thử lại.',
  QUEUE_TIMEOUT: 'Nhiều người đang tra ARTE cùng lúc, chờ một lát rồi thử lại.',
  TIMEOUT: 'ARTE trả lời quá lâu nên chưa tra được.',
  UPSTREAM_NETWORK_ERROR: 'Chưa kết nối được tới ARTE.',
  ARTE_CONFIG_MISSING: 'Chưa có tài khoản tra ARTE trên máy chủ. Báo quản trị giúp nhé.',
  UNKNOWN_ERROR: 'ARTE đang trục trặc nên chưa tra được, không phải hết hàng.',
};

const GIMMERSTA_MESSAGES: Record<string, string> = {
  INVALID_INPUT: 'Mã hoặc đường dẫn sản phẩm chưa đúng.',
  PRODUCT_NOT_FOUND: 'Không thấy mã này trên Sandberg.',
  AUTHENTICATION_FAILED: 'Sandberg không cho đăng nhập nên chưa tra được. Báo quản trị giúp nhé.',
  CONFIG_MISSING: 'Chưa có tài khoản tra Sandberg trên máy chủ. Báo quản trị giúp nhé.',
  UPSTREAM_UNCLASSIFIED: 'Chưa đọc được số tồn trên trang Sandberg.',
  RATE_LIMITED: 'Tra hơi nhiều lần liền nhau, chờ một phút rồi thử lại.',
  QUEUE_FULL: 'Nhiều người đang tra Sandberg cùng lúc, chờ một lát rồi thử lại.',
  QUEUE_TIMEOUT: 'Nhiều người đang tra Sandberg cùng lúc, chờ một lát rồi thử lại.',
  TIMEOUT: 'Sandberg trả lời quá lâu nên chưa tra được.',
  UPSTREAM_NETWORK_ERROR: 'Chưa kết nối được tới Sandberg.',
  UNKNOWN_ERROR: 'Sandberg đang trục trặc nên chưa tra được, không phải hết hàng.',
};

/** Lỗi do nhập sai: phải sửa ô nhập, bấm thử lại cũng vô ích. */
export function isInputError(err: unknown): boolean {
  return err instanceof RequestError && err.code.startsWith('INVALID_') && err.code !== 'INVALID_UPSTREAM_RESPONSE';
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<{ response: Response; timedOut: () => boolean }> {
  const controller = new AbortController();
  let didTimeout = false;
  const timer = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    return { response, timedOut: () => didTimeout };
  } catch (err) {
    if (didTimeout) {
      throw new RequestError('Quá thời gian phản hồi từ máy chủ.', 'TIMEOUT', 504);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

function isApiError(value: unknown): value is ApiError {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as { error?: unknown };
  if (typeof record.error !== 'object' || record.error === null) return false;
  const inner = record.error as { message?: unknown };
  return typeof inner.message === 'string' && inner.message.trim().length > 0;
}

function catalogStatusMessage(status: number): string {
  if (status === 429) return 'Tải quá nhiều lần trong thời gian ngắn. Vui lòng chờ một lát rồi thử lại.';
  if (status === 504 || status === 408) return 'Odoo phản hồi quá lâu. Vui lòng thử lại.';
  if (status >= 500) return 'Không tải được tồn kho từ máy chủ. Vui lòng thử lại sau giây lát.';
  return 'Không tải được dữ liệu tồn kho. Vui lòng thử lại.';
}

export async function fetchCatalog(options?: {
  refresh?: boolean;
  signal?: AbortSignal;
}): Promise<CatalogResponse> {
  const url = options?.refresh ? '/api/catalog?refresh=1' : '/api/catalog';
  try {
    const { response } = await fetchWithTimeout(
      url,
      { method: 'GET', headers: { Accept: 'application/json' } },
      CATALOG_TIMEOUT_MS,
      options?.signal
    );

    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message = isApiError(payload)
        ? payload.error.message
        : catalogStatusMessage(response.status);
      const code = isApiError(payload) ? payload.error.code : `HTTP_${response.status}`;
      throw new RequestError(message, code, response.status);
    }

    if (
      typeof payload !== 'object' ||
      payload === null ||
      !Array.isArray((payload as CatalogResponse).items)
    ) {
      throw new RequestError('Dữ liệu tồn kho trả về không hợp lệ.', 'INVALID_RESPONSE');
    }

    return payload as CatalogResponse;
  } catch (err) {
    if (err instanceof RequestError) {
      if (err.code === 'TIMEOUT') {
        throw new RequestError('Máy chủ phản hồi quá lâu. Vui lòng thử lại.', 'TIMEOUT', 504);
      }
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new RequestError(
      'Không kết nối được tới máy chủ. Kiểm tra lại mạng rồi thử lại.',
      'NETWORK_ERROR'
    );
  }
}

interface SupplierEnvelope<T> {
  success?: boolean;
  code?: string;
  data?: T;
}

function arteMessageFor(code: string | undefined): string {
  if (code && ARTE_MESSAGES[code]) return ARTE_MESSAGES[code];
  return ARTE_MESSAGES.UNKNOWN_ERROR!;
}

export async function fetchArteBatches(
  reference: string,
  signal?: AbortSignal
): Promise<ArteBatchesData> {
  const trimmed = reference.trim();
  if (!trimmed) {
    throw new RequestError('Vui lòng nhập mã sản phẩm ARTE', 'INVALID_REFERENCE');
  }

  try {
    const { response } = await fetchWithTimeout(
      `/api/arte/batches?reference=${encodeURIComponent(trimmed)}`,
      { method: 'GET', headers: { Accept: 'application/json' } },
      SUPPLIER_TIMEOUT_MS,
      signal
    );

    const payload = (await response.json().catch(() => null)) as SupplierEnvelope<ArteBatchesData> | null;
    if (!response.ok || !payload?.data) {
      const code = payload?.code || 'UNKNOWN_ERROR';
      throw new RequestError(arteMessageFor(code), code, response.status);
    }
    return payload.data;
  } catch (err) {
    if (err instanceof RequestError) {
      if (err.code === 'TIMEOUT') {
        throw new RequestError(ARTE_MESSAGES.TIMEOUT!, 'TIMEOUT', 504);
      }
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new RequestError(ARTE_MESSAGES.UPSTREAM_NETWORK_ERROR!, 'NETWORK_ERROR');
  }
}

export async function checkArteStock(
  params: { reference: string; batch: string; amount: number },
  signal?: AbortSignal
): Promise<ArteCheckData> {
  if (!Number.isFinite(params.amount) || params.amount <= 0) {
    throw new RequestError('Số lượng tra cứu phải lớn hơn 0', 'INVALID_AMOUNT');
  }

  try {
    const { response } = await fetchWithTimeout(
      '/api/arte/check',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          reference: params.reference.trim(),
          batch: params.batch.trim(),
          amount: params.amount,
        }),
      },
      SUPPLIER_TIMEOUT_MS,
      signal
    );

    const payload = (await response.json().catch(() => null)) as SupplierEnvelope<ArteCheckData> | null;
    if (!response.ok || !payload?.data) {
      const code = payload?.code || 'UNKNOWN_ERROR';
      throw new RequestError(arteMessageFor(code), code, response.status);
    }
    return payload.data;
  } catch (err) {
    if (err instanceof RequestError) {
      if (err.code === 'TIMEOUT') {
        throw new RequestError(ARTE_MESSAGES.TIMEOUT!, 'TIMEOUT', 504);
      }
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new RequestError(ARTE_MESSAGES.UPSTREAM_NETWORK_ERROR!, 'NETWORK_ERROR');
  }
}

export async function fetchGimmerstaStock(
  product: string,
  signal?: AbortSignal
): Promise<GimmerstaStockData> {
  const trimmed = product.trim();
  if (!trimmed) {
    throw new RequestError('Vui lòng nhập mã hoặc link sản phẩm.', 'INVALID_INPUT');
  }

  try {
    const { response } = await fetchWithTimeout(
      `/api/gimmersta/stock?product=${encodeURIComponent(trimmed)}`,
      { method: 'GET', headers: { Accept: 'application/json' } },
      SUPPLIER_TIMEOUT_MS,
      signal
    );

    const payload = (await response.json().catch(() => null)) as SupplierEnvelope<GimmerstaStockData> | null;
    if (!response.ok || !payload?.success || !payload.data) {
      const code = payload?.code || 'UNKNOWN_ERROR';
      throw new RequestError(
        GIMMERSTA_MESSAGES[code] ?? GIMMERSTA_MESSAGES.UNKNOWN_ERROR!,
        code,
        response.status
      );
    }
    return payload.data;
  } catch (err) {
    if (err instanceof RequestError) {
      if (err.code === 'TIMEOUT') {
        throw new RequestError(GIMMERSTA_MESSAGES.TIMEOUT!, 'TIMEOUT', 504);
      }
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    if (err instanceof TypeError) {
      throw new RequestError(GIMMERSTA_MESSAGES.UPSTREAM_NETWORK_ERROR!, 'NETWORK_ERROR');
    }
    throw new RequestError(GIMMERSTA_MESSAGES.UNKNOWN_ERROR!, 'UNKNOWN_ERROR');
  }
}
