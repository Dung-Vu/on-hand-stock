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
  INVALID_REFERENCE:
    'Mã sản phẩm không hợp lệ (tối đa 40 ký tự chữ cái, số, dấu chấm, gạch ngang).',
  INVALID_BATCH: 'Lô hàng đã chọn không hợp lệ cho mã sản phẩm này.',
  INVALID_AMOUNT: 'Số lượng tra cứu phải là số lớn hơn 0 và không vượt quá 100.000.',
  INVALID_INPUT: 'Thông tin nhập vào không hợp lệ. Vui lòng kiểm tra lại.',
  PRODUCT_NOT_FOUND: 'Không tìm thấy sản phẩm hoặc lô hàng trên hệ thống ARTE.',
  AUTHENTICATION_FAILED: 'Không thể xác thực với hệ thống ARTE. Vui lòng liên hệ quản trị viên.',
  SESSION_EXPIRED: 'Phiên kết nối ARTE đã hết hạn. Vui lòng thử lại.',
  UPSTREAM_MAINTENANCE:
    'Hệ thống tra tồn của ARTE đang bảo trì nên chưa tra được, không phải hết hàng. Vui lòng thử lại sau.',
  UPSTREAM_ENDPOINT_MISSING:
    'Hệ thống ARTE tạm thời thay đổi giao diện tra cứu, vui lòng liên hệ kỹ thuật.',
  UPSTREAM_TOKEN_MISSING: 'Không thể lấy token bảo mật từ ARTE. Vui lòng thử lại sau.',
  UPSTREAM_SNAPSHOT_MISSING: 'Không tìm thấy dữ liệu form kiểm tra tồn kho từ ARTE.',
  UPSTREAM_UNCLASSIFIED:
    'Không thể xác định trạng thái tồn kho từ ARTE. Vui lòng liên hệ bộ phận hỗ trợ.',
  UPSTREAM_UPDATE_ERROR:
    'Hệ thống ARTE tạm thời không phản hồi yêu cầu tra cứu. Vui lòng thử lại sau.',
  INVALID_UPSTREAM_RESPONSE: 'Phản hồi từ ARTE không hợp lệ. Vui lòng thử lại sau.',
  UPSTREAM_LOGIN_UNAVAILABLE: 'Không thể truy cập hệ thống đăng nhập ARTE. Vui lòng thử lại sau.',
  RATE_LIMITED: 'Quá nhiều yêu cầu tra cứu trong thời gian ngắn. Vui lòng đợi 1 phút rồi thử lại.',
  QUEUE_FULL: 'Hệ thống tra cứu ARTE đang bận xử lý nhiều yêu cầu, vui lòng thử lại sau giây lát.',
  QUEUE_TIMEOUT: 'Yêu cầu trong hàng đợi đã quá thời gian phản hồi, vui lòng thử lại sau.',
  CLIENT_ABORTED: 'Yêu cầu tra cứu đã bị hủy.',
  TIMEOUT: 'Yêu cầu tới hệ thống ARTE đã quá thời gian phản hồi (timeout). Vui lòng thử lại sau.',
  UPSTREAM_NETWORK_ERROR: 'Không thể kết nối tới máy chủ ARTE. Vui lòng kiểm tra kết nối mạng.',
  ARTE_CONFIG_MISSING: 'Hệ thống chưa được cấu hình tài khoản tra cứu ARTE.',
  UNKNOWN_ERROR: 'Có lỗi xảy ra khi tra cứu từ ARTE. Vui lòng thử lại sau.',
};

const GIMMERSTA_MESSAGES: Record<string, string> = {
  INVALID_INPUT: 'Nhập mã sản phẩm hoặc link chi tiết Gimmersta hợp lệ.',
  PRODUCT_NOT_FOUND: 'Không tìm thấy đúng mã sản phẩm trên Gimmersta.',
  AUTHENTICATION_FAILED: 'Không thể đăng nhập Gimmersta. Vui lòng liên hệ quản trị viên.',
  CONFIG_MISSING: 'Chưa cấu hình tài khoản Gimmersta trên máy chủ.',
  UPSTREAM_UNCLASSIFIED:
    'Không đọc được trạng thái tồn từ Gimmersta. Vui lòng xem trực tiếp website.',
  RATE_LIMITED: 'Tra cứu quá nhiều lần. Vui lòng thử lại sau một phút.',
  QUEUE_FULL: 'Hệ thống tra cứu đang bận. Vui lòng thử lại sau.',
  QUEUE_TIMEOUT: 'Yêu cầu chờ quá lâu. Vui lòng thử lại sau.',
  UPSTREAM_NETWORK_ERROR: 'Không kết nối được tới Gimmersta. Vui lòng thử lại sau.',
};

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
      const message =
        (code && GIMMERSTA_MESSAGES[code]) ||
        'Không thể tra cứu Gimmersta lúc này. Vui lòng thử lại sau.';
      throw new RequestError(message, code, response.status);
    }
    return payload.data;
  } catch (err) {
    if (err instanceof RequestError) {
      if (err.code === 'TIMEOUT') {
        throw new RequestError('Gimmersta phản hồi quá lâu. Vui lòng thử lại sau.', 'TIMEOUT', 504);
      }
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    if (err instanceof TypeError) {
      throw new RequestError('Không kết nối được máy chủ tra cứu.', 'NETWORK_ERROR');
    }
    throw new RequestError('Không thể tra cứu Gimmersta lúc này. Vui lòng thử lại sau.', 'UNKNOWN_ERROR');
  }
}
