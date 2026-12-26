import { useCallback, useEffect, useRef, useState } from 'react';
import type { CatalogResponse } from '@shared/catalog';
import { fetchCatalog } from './client';

const AUTO_RELOAD_AFTER_MS = 5 * 60 * 1000;

export interface CatalogState {
  data: CatalogResponse | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh: () => void;
  reload: () => void;
}

export function useCatalog(): CatalogState {
  const [data, setData] = useState<CatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasDataRef = useRef(false);
  const lastLoadedAtRef = useRef(0);
  const requestSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback((forceRefresh: boolean) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++requestSeqRef.current;

    if (hasDataRef.current) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    fetchCatalog({ refresh: forceRefresh, signal: controller.signal })
      .then((res) => {
        if (seq !== requestSeqRef.current) return;
        hasDataRef.current = true;
        lastLoadedAtRef.current = Date.now();
        setData(res);
        setLoading(false);
        setRefreshing(false);
      })
      .catch((err: unknown) => {
        if (seq !== requestSeqRef.current) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const message =
          err instanceof Error ? err.message : 'Không tải được dữ liệu tồn kho. Vui lòng thử lại.';
        setError(message);
        setLoading(false);
        setRefreshing(false);
      });
  }, []);

  useEffect(() => {
    load(false);
    return () => {
      abortRef.current?.abort();
    };
  }, [load]);

  // Quay lại tab sau hơn 5 phút thì tự tải số mới mà vẫn giữ nguyên bảng đang xem.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (lastLoadedAtRef.current === 0) return;
      if (Date.now() - lastLoadedAtRef.current >= AUTO_RELOAD_AFTER_MS) {
        load(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [load]);

  const refresh = useCallback(() => load(true), [load]);
  const reload = useCallback(() => load(false), [load]);

  return { data, loading, refreshing, error, refresh, reload };
}
