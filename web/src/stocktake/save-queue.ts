import type { SheetLine } from '@shared/stocktake';
import { RequestError } from '../api/client';
import { formatNumber } from '../catalog/select';
import type { LinePatchBody } from './api';
import {
  pendingToPatchBody,
  readPendingMap,
  removePendingEntry,
  upsertPendingEntry,
  type PendingEntry,
  type PendingMap,
} from './pending';

export const BACKOFF_DELAYS_MS = [2_000, 5_000, 15_000, 30_000] as const;

export interface DroppedItemNotice {
  productId: number;
  productName: string;
  countedQty?: number | null;
  reason: string;
  message: string;
}

export interface SaveQueueDeps {
  sheetId: number;
  userId: number;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  send: (productId: number, body: LinePatchBody) => Promise<SheetLine>;
  resolveProductName: (productId: number) => string;
  isOnline?: () => boolean;
  scheduleRetry?: (delayMs: number, fn: () => void) => ReturnType<typeof setTimeout>;
  cancelRetry?: (handle: ReturnType<typeof setTimeout>) => void;
  now?: () => string;
  onPendingChange: (pending: PendingMap) => void;
  onSaved: (line: SheetLine) => void;
  onDropped: (notice: DroppedItemNotice) => void;
  onAuthError?: (message: string) => void;
  onSheetLocked?: () => void;
}

export interface SaveQueue {
  getPending: () => PendingMap;
  getVersion: () => number;
  isFetchStale: (startedVersion: number) => boolean;
  enqueue: (productId: number, patch: { countedQty?: number | null; note?: string }) => void;
  flush: (options?: { resetBackoff?: boolean }) => Promise<void>;
  whenIdle: () => Promise<void>;
  dispose: () => void;
}

// Chặn blur bắn lại lần gửi thứ hai ngay sau khi Enter đã lưu và nhảy sang món kế.
export function createEnterBlurGuard() {
  let skipNextBlur = false;
  return {
    markSubmittedByEnter() {
      skipNextBlur = true;
    },
    reset() {
      skipNextBlur = false;
    },
    consumeBlurSkip(): boolean {
      if (!skipNextBlur) return false;
      skipNextBlur = false;
      return true;
    },
  };
}

function isPermanentItemError(err: unknown): err is RequestError {
  return (
    err instanceof RequestError &&
    (err.status === 400 || err.status === 404 || err.status === 409)
  );
}

function isAuthError(err: unknown): boolean {
  return err instanceof RequestError && (err.status === 401 || err.status === 403);
}

function buildDroppedNotice(
  entry: PendingEntry,
  productName: string,
  err: RequestError
): DroppedItemNotice {
  const valuePart =
    'countedQty' in entry
      ? entry.countedQty === null || entry.countedQty === undefined
        ? 'xoá số đếm'
        : `số đếm ${formatNumber(entry.countedQty)}`
      : 'ghi chú';

  let reason = 'vì dữ liệu không hợp lệ';
  if (err.status === 409) reason = 'vì phiếu đã chốt';
  else if (err.status === 404) reason = 'vì không thấy sản phẩm trong phiếu';
  else if (err.message) {
    const clean = err.message.trim().replace(/\.$/, '');
    if (clean) {
      reason = clean.toLowerCase().startsWith('vì ')
        ? clean
        : `vì ${clean.charAt(0).toLowerCase()}${clean.slice(1)}`;
    }
  }

  return {
    productId: entry.productId,
    productName,
    countedQty: entry.countedQty,
    reason,
    message: `${productName}: ${valuePart} chưa được lưu ${reason}.`,
  };
}

export function createSaveQueue(deps: SaveQueueDeps): SaveQueue {
  const storage = deps.storage === undefined ? undefined : deps.storage;
  const nowFn = deps.now ?? (() => new Date().toISOString());
  const scheduleFn =
    deps.scheduleRetry ?? ((ms: number, fn: () => void) => setTimeout(fn, ms));
  const cancelFn = deps.cancelRetry ?? ((handle: ReturnType<typeof setTimeout>) => clearTimeout(handle));

  let pending: PendingMap = readPendingMap(deps.sheetId, deps.userId, storage);
  let version = 0;
  let seq = 0;
  // Hai hàng đợi của cùng phiếu có thể ghi trong cùng một mili giây.
  const queueId = Math.random().toString(36).slice(2, 8);
  let running: Promise<void> | null = null;
  let rerunRequested = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryAttempt = 0;
  let disposed = false;

  const cancelPendingRetry = () => {
    if (retryTimer !== null) {
      cancelFn(retryTimer);
      retryTimer = null;
    }
  };

  const scheduleNextRetry = () => {
    if (disposed) return;
    cancelPendingRetry();
    const delay =
      BACKOFF_DELAYS_MS[Math.min(retryAttempt, BACKOFF_DELAYS_MS.length - 1)] ?? 30_000;
    retryAttempt += 1;
    retryTimer = scheduleFn(delay, () => {
      retryTimer = null;
      if (!disposed) void flush();
    });
  };

  // So stamp ở cả bộ nhớ lẫn localStorage: phiếu có thể đã được mở lại bằng một hàng đợi khác và có số mới hơn.
  const settleEntry = (productId: number, stamp: string) => {
    if (readPendingMap(deps.sheetId, deps.userId, storage)[productId]?.updatedAt === stamp) {
      removePendingEntry(deps.sheetId, deps.userId, productId, storage);
    }
    if (pending[productId]?.updatedAt !== stamp) return;
    pending = Object.fromEntries(
      Object.entries(pending).filter(([id]) => Number(id) !== productId)
    ) as PendingMap;
    deps.onPendingChange(pending);
  };

  // Rời trang giữa chừng vẫn gửi nốt; chỉ thôi hẹn giờ thử lại. Lỗi thì số nằm lại chờ mở phiếu lần sau.
  const drainOnce = async () => {
    while (true) {
      if (deps.isOnline && !deps.isOnline()) break;

      const entries = Object.values(pending);
      if (entries.length === 0) {
        retryAttempt = 0;
        break;
      }

      const entry = entries[0];
      if (!entry) break;
      const stamp = entry.updatedAt;
      // Tăng phiên bản cả lúc bắt đầu gửi để bản GET nền khởi hành trước đó bị bỏ qua.
      version += 1;

      try {
        const saved = await deps.send(entry.productId, pendingToPatchBody(entry));
        version += 1;
        retryAttempt = 0;
        deps.onSaved(saved);

        // Chỉ xoá khỏi hàng đợi nếu chưa có lần sửa mới hơn trong lúc request đang đi.
        settleEntry(entry.productId, stamp);
      } catch (err: unknown) {
        if (disposed) break;

        if (isPermanentItemError(err)) {
          settleEntry(entry.productId, stamp);
          deps.onDropped(buildDroppedNotice(entry, deps.resolveProductName(entry.productId), err));
          if (err.status === 409) deps.onSheetLocked?.();
          // Tiếp tục gửi các món phía sau để một món lỗi 400/404 không làm kẹt cả phiếu.
          continue;
        }

        // Lỗi 401/403/429/5xx/mạng: giữ nguyên trong pending và dừng lượt gửi hiện tại.
        if (isAuthError(err)) {
          deps.onAuthError?.(
            err instanceof RequestError && err.message
              ? `${err.message} Số đếm vẫn được giữ trên máy này.`
              : 'Phiên đăng nhập không hợp lệ. Số đếm vẫn được giữ trên máy này.'
          );
        } else {
          scheduleNextRetry();
        }
        break;
      }
    }
  };

  const flush = (options?: { resetBackoff?: boolean }): Promise<void> => {
    if (options?.resetBackoff) {
      cancelPendingRetry();
      retryAttempt = 0;
    } else if (retryTimer !== null) {
      // Đang chờ giãn nhịp thử lại thì không gọi sớm khi vòng lặp 20 giây chạy.
      return running ?? Promise.resolve();
    }
    if (running) {
      if (options?.resetBackoff) rerunRequested = true;
      return running;
    }
    let current!: Promise<void>;
    current = (async () => {
      try {
        do {
          rerunRequested = false;
          await drainOnce();
        } while (!disposed && rerunRequested && (!deps.isOnline || deps.isOnline()));
      } finally {
        if (running === current) running = null;
      }
    })();
    running = current;
    return current;
  };

  const enqueue = (productId: number, patch: { countedQty?: number | null; note?: string }) => {
    if (disposed) return;
    version += 1;
    const stamp = `${nowFn()}#${queueId}-${++seq}`;
    pending = upsertPendingEntry(
      deps.sheetId,
      deps.userId,
      { productId, ...patch, updatedAt: stamp },
      storage
    );
    deps.onPendingChange(pending);
    void flush({ resetBackoff: true });
  };

  return {
    getPending: () => pending,
    getVersion: () => version,
    isFetchStale: (startedVersion: number) => version !== startedVersion,
    enqueue,
    flush,
    whenIdle: async () => {
      while (running) {
        await running;
      }
    },
    dispose: () => {
      disposed = true;
      cancelPendingRetry();
    },
  };
}
