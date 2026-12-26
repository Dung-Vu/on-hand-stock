import { useCallback, useEffect, useRef, useState } from 'react';
import type { Sheet, User } from '@shared/stocktake';
import {
  deleteSheet,
  fetchSheet,
  lockSheet,
  refreshSheet,
  saveSheetLine,
  unlockSheet,
} from './api';
import type { PendingMap } from './pending';
import { createSaveQueue, type DroppedItemNotice, type SaveQueue } from './save-queue';

const POLL_INTERVAL_MS = 20_000;

export function useSheetSync(sheetId: number, user: User, onDeleted: () => void) {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [noticeError, setNoticeError] = useState('');
  const [droppedNotices, setDroppedNotices] = useState<DroppedItemNotice[]>([]);
  const [pending, setPending] = useState<PendingMap>({});
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [busyAction, setBusyAction] = useState(false);

  const editingIdRef = useRef<number | null>(null);
  const sheetRef = useRef<Sheet | null>(null);
  sheetRef.current = sheet;
  const queueRef = useRef<SaveQueue | null>(null);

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
      const startVersion = queueRef.current?.getVersion() ?? 0;
      if (!background) {
        setLoading(true);
        setLoadError('');
      }
      try {
        const fresh = await fetchSheet(sheetId);
        // Nếu trong lúc tải nền có lần lưu mới bắt đầu hoặc hoàn tất thì bỏ bản GET cũ để không đè số mới.
        if (background && queueRef.current?.isFetchStale(startVersion)) {
          return null;
        }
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

  useEffect(() => {
    let active = true;
    setDroppedNotices([]);
    const queue = createSaveQueue({
      sheetId,
      userId: user.id,
      send: (productId, body) => saveSheetLine(sheetId, productId, body),
      resolveProductName: (productId) =>
        sheetRef.current?.lines.find((l) => l.productId === productId)?.name ??
        `Sản phẩm #${productId}`,
      isOnline: () => (typeof navigator === 'undefined' ? true : navigator.onLine),
      onPendingChange: (next) => {
        if (active) setPending({ ...next });
      },
      onSaved: (saved) => {
        if (!active) return;
        setSheet((prev) =>
          prev
            ? { ...prev, lines: prev.lines.map((l) => (l.productId === saved.productId ? saved : l)) }
            : prev
        );
      },
      onDropped: (notice) => {
        if (active) setDroppedNotices((prev) => [...prev, notice]);
      },
      onAuthError: (message) => {
        if (active) setNoticeError(message);
      },
      onSheetLocked: () => {
        if (active) void loadSheet(true);
      },
    });
    queueRef.current = queue;
    setPending({ ...queue.getPending() });

    void loadSheet(false).then((loaded) => {
      if (!active) return;
      if (navigator.onLine) void queue.flush({ resetBackoff: true });
      if (loaded && loaded.status === 'counting') {
        const refreshStart = queue.getVersion();
        void refreshSheet(sheetId)
          .then((refreshed) => {
            if (active && !queue.isFetchStale(refreshStart)) {
              mergeServerSheet(refreshed, true);
            }
          })
          .catch(() => {
            // Bỏ qua lỗi làm mới nền theo hợp đồng.
          });
      }
    });

    return () => {
      active = false;
      queue.dispose();
      if (queueRef.current === queue) queueRef.current = null;
    };
  }, [sheetId, user.id, loadSheet, mergeServerSheet]);

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      void queueRef.current?.flush({ resetBackoff: true });
    };
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!sheet || sheet.status !== 'counting') return;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void loadSheet(true);
      if (navigator.onLine) void queueRef.current?.flush();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [sheet?.status, loadSheet]);

  const saveLinePatch = useCallback(
    (productId: number, patch: { countedQty?: number | null; note?: string }) => {
      setNoticeError('');
      queueRef.current?.enqueue(productId, patch);
    },
    []
  );

  const flushPending = useCallback(() => {
    void queueRef.current?.flush({ resetBackoff: true });
  }, []);

  const dismissDroppedNotices = useCallback(() => setDroppedNotices([]), []);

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
    droppedNotices,
    dismissDroppedNotices,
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
