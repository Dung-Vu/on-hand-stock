import type { SheetLine } from '@shared/stocktake';
import type { LinePatchBody } from './api';
import { computeDiff } from './sheet-select';

export interface PendingEntry {
  productId: number;
  /** Chỉ có khi người dùng vừa đổi số đếm; bỏ trống nếu chỉ sửa ghi chú để không tính lại chênh lệch. */
  countedQty?: number | null;
  /** Chỉ có khi người dùng vừa sửa ghi chú. */
  note?: string;
  updatedAt: string;
}

export type PendingMap = Record<number, PendingEntry>;

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): StorageLike | null {
  return typeof localStorage !== 'undefined' ? localStorage : null;
}

export function pendingStorageKey(sheetId: number, userId: number): string {
  return `stocktake_pending:${sheetId}:${userId}`;
}

export function pendingToPatchBody(entry: PendingEntry): LinePatchBody {
  const body: LinePatchBody = {};
  if ('countedQty' in entry) body.countedQty = entry.countedQty;
  if ('note' in entry && entry.note !== undefined) body.note = entry.note;
  return body;
}

export function readPendingMap(
  sheetId: number,
  userId: number,
  storage: StorageLike | null = defaultStorage()
): PendingMap {
  if (!storage) return {};
  try {
    const raw = storage.getItem(pendingStorageKey(sheetId, userId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return {};
    const out: PendingMap = {};
    for (const [key, val] of Object.entries(parsed)) {
      const id = Number(key);
      if (!Number.isSafeInteger(id) || typeof val !== 'object' || val === null) continue;
      const rawEntry = val as Record<string, unknown>;
      const hasQty =
        'countedQty' in rawEntry &&
        (rawEntry.countedQty === null || typeof rawEntry.countedQty === 'number');
      const hasNote = 'note' in rawEntry && typeof rawEntry.note === 'string';
      if (!hasQty && !hasNote) continue;
      const entry: PendingEntry = {
        productId: id,
        updatedAt: typeof rawEntry.updatedAt === 'string' ? rawEntry.updatedAt : '',
      };
      if (hasQty) entry.countedQty = rawEntry.countedQty as number | null;
      if (hasNote) entry.note = rawEntry.note as string;
      out[id] = entry;
    }
    return out;
  } catch {
    return {};
  }
}

export function writePendingMap(
  sheetId: number,
  userId: number,
  map: PendingMap,
  storage: StorageLike | null = defaultStorage()
): void {
  if (!storage) return;
  const key = pendingStorageKey(sheetId, userId);
  try {
    if (Object.keys(map).length === 0) {
      storage.removeItem(key);
    } else {
      storage.setItem(key, JSON.stringify(map));
    }
  } catch {
    // Bỏ qua khi bộ nhớ cục bộ hết hạn mức.
  }
}

export function upsertPendingEntry(
  sheetId: number,
  userId: number,
  patch: {
    productId: number;
    countedQty?: number | null;
    note?: string;
    updatedAt?: string;
  },
  storage: StorageLike | null = defaultStorage()
): PendingMap {
  const current = readPendingMap(sheetId, userId, storage);
  const existing = current[patch.productId];
  // Gộp với mục đang chờ để không mất số đếm khi sửa thêm ghi chú hoặc ngược lại.
  const merged: PendingEntry = {
    productId: patch.productId,
    updatedAt: patch.updatedAt ?? new Date().toISOString(),
  };
  if ('countedQty' in patch) {
    merged.countedQty = patch.countedQty;
  } else if (existing && 'countedQty' in existing) {
    merged.countedQty = existing.countedQty;
  }
  if ('note' in patch && patch.note !== undefined) {
    merged.note = patch.note;
  } else if (existing && 'note' in existing && existing.note !== undefined) {
    merged.note = existing.note;
  }

  const next: PendingMap = { ...current, [patch.productId]: merged };
  writePendingMap(sheetId, userId, next, storage);
  return next;
}

export function removePendingEntry(
  sheetId: number,
  userId: number,
  productId: number,
  storage: StorageLike | null = defaultStorage()
): PendingMap {
  const current = readPendingMap(sheetId, userId, storage);
  if (!(productId in current)) return current;
  const next: PendingMap = { ...current };
  delete next[productId];
  writePendingMap(sheetId, userId, next, storage);
  return next;
}

export function clearPendingMap(
  sheetId: number,
  userId: number,
  storage: StorageLike | null = defaultStorage()
): void {
  writePendingMap(sheetId, userId, {}, storage);
}

export function mergePendingLines(
  serverLines: readonly SheetLine[],
  pending: PendingMap,
  username: string
): SheetLine[] {
  if (Object.keys(pending).length === 0) return [...serverLines];
  return serverLines.map((line) => {
    const entry = pending[line.productId];
    if (!entry) return line;
    const nextLine: SheetLine = { ...line };
    if ('countedQty' in entry) {
      nextLine.countedQty = entry.countedQty ?? null;
      nextLine.difference = computeDiff(nextLine.countedQty, line.systemQty);
      nextLine.countedBy = nextLine.countedQty === null ? null : username;
      nextLine.countedAt = nextLine.countedQty === null ? null : entry.updatedAt;
    }
    if ('note' in entry && entry.note !== undefined) {
      nextLine.note = entry.note;
    }
    return nextLine;
  });
}
