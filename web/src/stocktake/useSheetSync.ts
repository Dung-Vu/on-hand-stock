import { useCallback, useEffect, useRef, useState } from 'react';
import type { Sheet, User } from '@shared/stocktake';
import { RequestError } from '../api/client';
import {
  deleteSheet,
  fetchSheet,
  lockSheet,
  refreshSheet,
  saveSheetLine,
  unlockSheet,
} from './api';
import {
  pendingToPatchBody,
  readPendingMap,
  removePendingEntry,
  upsertPendingEntry,
  type PendingMap,
} from './pending';

const POLL_INTERVAL_MS = 20_000;

function isRetryableError(err: unknown): boolean {
  if (err instanceof RequestError) {
    return err.code === 'NETWORK_ERROR' || err.code === 'TIMEOUT' || (err.status ?? 0) >= 500;
  }
  return true;
}

export function useSheetSync(sheetId: number, user: User, onDeleted: () => void) {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [noticeError, setNoticeError] = useState('');
  const [pending, setPending] = useState<PendingMap>(() => readPendingMap(sheetId, user.id));
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [busyAction, setBusyAction] = useState(false);

  const editingIdRef = useRef<number | null>(null);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  const mergeServerSheet = useCallback((fresh: Sheet, preserveEditing: boolean) => {
    setSheet((prev) => {
      if (preserveEditing && prev && editingIdRef.current !== null) {
        const keepLine = prev.lines.find((l) => l.productId === editingIdRef.current);
        if (keepLine) {
          return {
            ...fresh,
            lines: fresh.lines.map((l) => (l.productId === keepLine.productId ? keepLine : l)),
          };
        }
      }
      return fresh;
    });
  }, []);

  const loadSheet = useCallback(
    async (background = false): Promise<Sheet | null> => {
      if (!background) {
        setLoading(true);
        setLoadError('');
      }
      try {
        const fresh = await fetchSheet(sheetId);
        mergeServerSheet(fresh, background);
        setLoadError('');
        return fresh;
      } catch (err: unknown) {
        if (!background) {
          setLoadError(err instanceof Error ? err.message : 'Không tải được phiếu kiểm kho.');
        }
        return null;
      } finally {
        if (!background) setLoading(false);
      }
    },
    [sheetId, mergeServerSheet]
  );

  const flushPending = useCallback(async () => {
    const entries = Object.values(pendingRef.current);
    if (entries.length === 0) return;
    for (const entry of entries) {
      const stamp = entry.updatedAt;
      try {
        const saved = await saveSheetLine(sheetId, entry.productId, pendingToPatchBody(entry));
        // Chỉ xoá khỏi hàng đợi nếu chưa có lần sửa mới hơn trong lúc request đang gửi.
        if (pendingRef.current[entry.productId]?.updatedAt === stamp) {
          setPending(removePendingEntry(sheetId, user.id, entry.productId));
        }
        setSheet((prev) =>
          prev
            ? {
                ...prev,
                lines: prev.lines.map((l) => (l.productId === saved.productId ? saved : l)),
              }
            : prev
        );
      } catch (err: unknown) {
        if (err instanceof RequestError && err.status === 409) {
          setPending(removePendingEntry(sheetId, user.id, entry.productId));
          setNoticeError('Phiếu đã bị chốt nên không thể lưu thêm.');
          void loadSheet(true);
        }
        return;
      }
    }
  }, [sheetId, user.id, loadSheet]);

  useEffect(() => {
    let active = true;
    setPending(readPendingMap(sheetId, user.id));
    void loadSheet(false).then((loaded) => {
      if (!active) return;
      if (navigator.onLine) void flushPending();
      // Mở phiếu đang đếm: cập nhật nền món mới và tồn hệ thống món chưa đếm, lỗi thì im lặng bỏ qua.
      if (loaded && loaded.status === 'counting') {
        void refreshSheet(sheetId)
          .then((refreshed) => {
            if (active) mergeServerSheet(refreshed, true);
          })
          .catch(() => {
            // Bỏ qua lỗi làm mới nền theo hợp đồng.
          });
      }
    });
    return () => {
      active = false;
    };
  }, [sheetId, user.id, loadSheet, flushPending, mergeServerSheet]);

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      void flushPending();
    };
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [flushPending]);

  useEffect(() => {
    if (!sheet || sheet.status !== 'counting') return;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void loadSheet(true);
      if (navigator.onLine && Object.keys(pendingRef.current).length > 0) {
        void flushPending();
      }
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [sheet?.status, loadSheet, flushPending]);

  const saveLinePatch = useCallback(
    async (productId: number, patch: { countedQty?: number | null; note?: string }) => {
      setNoticeError('');
      const stamp = new Date().toISOString();
      const nextMap = upsertPendingEntry(sheetId, user.id, { productId, ...patch, updatedAt: stamp });
      setPending(nextMap);
      const entry = nextMap[productId];
      if (!entry) return;

      try {
        const saved = await saveSheetLine(sheetId, productId, pendingToPatchBody(entry));
        if (pendingRef.current[productId]?.updatedAt === stamp) {
          setPending(removePendingEntry(sheetId, user.id, productId));
        }
        setSheet((prev) =>
          prev
            ? {
                ...prev,
                lines: prev.lines.map((l) => (l.productId === saved.productId ? saved : l)),
              }
            : prev
        );
      } catch (err: unknown) {
        if (err instanceof RequestError && err.status === 409) {
          setPending(removePendingEntry(sheetId, user.id, productId));
          setNoticeError('Phiếu đã bị chốt nên không thể sửa số đếm.');
          void loadSheet(true);
        } else if (!isRetryableError(err) && !(err instanceof RequestError && err.status === 401)) {
          setPending(removePendingEntry(sheetId, user.id, productId));
          setNoticeError(err instanceof Error ? err.message : 'Không lưu được thay đổi.');
        }
      }
    },
    [sheetId, user.id, loadSheet]
  );

  const runLock = useCallback(async () => {
    if (!sheet) return false;
    setBusyAction(true);
    setNoticeError('');
    try {
      const summary = await lockSheet(sheet.id);
      setSheet((prev) => (prev ? { ...prev, ...summary } : prev));
      return true;
    } catch (err: unknown) {
      setNoticeError(err instanceof Error ? err.message : 'Không chốt được phiếu.');
      return false;
    } finally {
      setBusyAction(false);
    }
  }, [sheet]);

  const runUnlock = useCallback(async () => {
    if (!sheet) return;
    setBusyAction(true);
    setNoticeError('');
    try {
      const summary = await unlockSheet(sheet.id);
      setSheet((prev) => (prev ? { ...prev, ...summary } : prev));
    } catch (err: unknown) {
      setNoticeError(err instanceof Error ? err.message : 'Không mở lại được phiếu.');
    } finally {
      setBusyAction(false);
    }
  }, [sheet]);

  const runDelete = useCallback(async () => {
    if (!sheet) return false;
    setBusyAction(true);
    setNoticeError('');
    try {
      await deleteSheet(sheet.id);
      onDeleted();
      return true;
    } catch (err: unknown) {
      setNoticeError(err instanceof Error ? err.message : 'Không xoá được phiếu.');
      return false;
    } finally {
      setBusyAction(false);
    }
  }, [sheet, onDeleted]);

  const setEditingProductId = useCallback((productId: number, active: boolean) => {
    editingIdRef.current = active
      ? productId
      : editingIdRef.current === productId
        ? null
        : editingIdRef.current;
  }, []);

  return {
    sheet,
    loading,
    loadError,
    noticeError,
    pending,
    online,
    busyAction,
    loadSheet,
    flushPending,
    saveLinePatch,
    runLock,
    runUnlock,
    runDelete,
    setEditingProductId,
  };
}
