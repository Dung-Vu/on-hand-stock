import { useCallback, useEffect, useState } from 'react';
import type { ApiError } from '@shared/catalog';
import type { LoginResponse, Role, User } from '@shared/stocktake';
import { RequestError } from '../api/client';

const TOKEN_KEY = 'stocktake_token';
const USER_KEY = 'stocktake_user';
const AUTH_TIMEOUT_MS = 25_000;

type SessionListener = (user: User | null) => void;
const listeners = new Set<SessionListener>();

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const u = parsed as Partial<User>;
    if (typeof u.id === 'number' && typeof u.username === 'string' && typeof u.role === 'string') {
      return u as User;
    }
    return null;
  } catch {
    return null;
  }
}

function emitSession(user: User | null) {
  for (const fn of listeners) fn(user);
}

export function saveSession(token: string, user: User): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    // Bỏ qua khi trình duyệt chặn localStorage.
  }
  emitSession(user);
}

export function clearSession(): void {
  // Chỉ xoá phiên đăng nhập, giữ nguyên hàng đợi số đếm chưa gửi trong localStorage.
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {
    // Bỏ qua lỗi lưu trữ cục bộ.
  }
  emitSession(null);
}

function readErrorPayload(payload: unknown): { code: string; message: string } | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const err = (payload as Partial<ApiError>).error;
  if (typeof err === 'object' && err !== null && typeof err.message === 'string') {
    return { code: typeof err.code === 'string' ? err.code : 'UNKNOWN', message: err.message };
  }
  return null;
}

function mapKnownCodeMessage(code: string | undefined): string | null {
  if (code === 'WAREHOUSE_EMPTY') return 'Kho này đang không có món nào để đếm.';
  return null;
}

function fallbackStatusMessage(status: number): string {
  if (status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  if (status === 403) return 'Tài khoản không có quyền thực hiện thao tác này.';
  if (status === 409) return 'Phiếu đã bị chốt hoặc xung đột dữ liệu.';
  if (status === 429) return 'Thao tác quá nhiều lần. Vui lòng đợi một lát rồi thử lại.';
  if (status === 503) return 'Dịch vụ kiểm kho tạm thời gián đoạn. Vui lòng thử lại.';
  return 'Yêu cầu thất bại. Vui lòng thử lại sau giây lát.';
}

export async function authFetch<T>(
  url: string,
  init: RequestInit = {},
  options: { requireAuth?: boolean; signal?: AbortSignal } = {}
): Promise<T> {
  const { requireAuth = true, signal } = options;
  const token = getAuthToken();
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (requireAuth && token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, AUTH_TIMEOUT_MS);

  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const response = await fetch(url, { ...init, headers, signal: controller.signal });
    if (response.status === 204) return undefined as T;
    const payload: unknown = await response.json().catch(() => null);

    if (!response.ok) {
      if (response.status === 401 && requireAuth) {
        clearSession();
      }
      const parsed = readErrorPayload(payload);
      const code = parsed?.code || (response.status === 401 ? 'UNAUTHENTICATED' : `HTTP_${response.status}`);
      throw new RequestError(
        mapKnownCodeMessage(code) || parsed?.message || fallbackStatusMessage(response.status),
        code,
        response.status
      );
    }

    return payload as T;
  } catch (err) {
    if (err instanceof RequestError) throw err;
    if (timedOut) {
      throw new RequestError('Máy chủ phản hồi quá lâu. Vui lòng thử lại.', 'TIMEOUT', 504);
    }
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new RequestError('Không kết nối được tới máy chủ. Kiểm tra lại mạng.', 'NETWORK_ERROR');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function login(username: string, password: string): Promise<User> {
  const res = await authFetch<LoginResponse>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ username: username.trim(), password }),
    },
    { requireAuth: false }
  );
  saveSession(res.token, res.user);
  return res.user;
}

export async function fetchMe(signal?: AbortSignal): Promise<User> {
  const user = await authFetch<User>('/api/auth/me', { method: 'GET' }, { signal });
  const token = getAuthToken();
  if (token) saveSession(token, user);
  return user;
}

export function fetchUsers(signal?: AbortSignal): Promise<User[]> {
  return authFetch<User[]>('/api/auth/users', { method: 'GET' }, { signal });
}

export function createUser(input: {
  username: string;
  password: string;
  role: Role;
}): Promise<User> {
  return authFetch<User>('/api/auth/users', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateUser(
  id: number,
  patch: { password?: string; role?: Role; active?: boolean }
): Promise<User> {
  return authFetch<User>(`/api/auth/users/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function useSession() {
  const [user, setUser] = useState<User | null>(() => (getAuthToken() ? getCachedUser() : null));
  const [checking, setChecking] = useState<boolean>(() => Boolean(getAuthToken()));

  useEffect(() => {
    listeners.add(setUser);
    return () => {
      listeners.delete(setUser);
    };
  }, []);

  useEffect(() => {
    if (!getAuthToken()) {
      setChecking(false);
      return;
    }
    const controller = new AbortController();
    fetchMe(controller.signal)
      .catch(() => {
        // Nếu mất mạng vẫn giữ user trong bộ nhớ để xem/ghi tạm; 401 đã tự xoá phiên trong authFetch.
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => controller.abort();
  }, []);

  const logout = useCallback(() => {
    clearSession();
  }, []);

  return { user, checking, logout };
}
