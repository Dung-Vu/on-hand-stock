import * as cheerio from 'cheerio';
import { GimmerstaError } from './parser.ts';

interface LivewireLoginState {
  fingerprint?: { name?: string; [key: string]: unknown };
  serverMemo: {
    data?: Record<string, unknown>;
    errors?: Record<string, unknown>;
    checksum?: string;
    [key: string]: unknown;
  };
}

interface LivewireLoginResponse {
  serverMemo?: {
    data?: Record<string, unknown>;
    errors?: Record<string, unknown>;
    checksum?: string;
    [key: string]: unknown;
  };
  effects?: { redirect?: string };
}

export type GimmerstaRequester = (
  path: string,
  options?: { method?: string; body?: string; headers?: Record<string, string> }
) => Promise<{ response: Response; url: string }>;

export async function performGimmerstaLogin(
  origin: string,
  email: string,
  password: string,
  request: GimmerstaRequester
): Promise<void> {
  const { response } = await request('/login');
  if (!response.ok) {
    throw new GimmerstaError('Không truy cập được trang đăng nhập', 'UPSTREAM_ERROR', 503);
  }
  const html = await response.text();
  const $ = cheerio.load(html);
  const form = $('form[wire\\:submit\\.prevent="attemptLogin"]').first();
  const initial = form.attr('wire:initial-data');
  const token = /window\.livewire_token\s*=\s*['"]([^'"]+)['"]/.exec(html)?.[1];
  if (!initial || !token) {
    throw new GimmerstaError(
      'Gimmersta đã thay đổi form đăng nhập',
      'UPSTREAM_UNCLASSIFIED',
      502
    );
  }

  let state: LivewireLoginState;
  try {
    state = JSON.parse(initial) as LivewireLoginState;
  } catch {
    throw new GimmerstaError('Form đăng nhập không hợp lệ', 'UPSTREAM_UNCLASSIFIED', 502);
  }

  const wireName = state.fingerprint?.name;
  if (!/^sub-domain\.partner-web\.http\.livewire\.login$/.test(wireName || '')) {
    throw new GimmerstaError('Form đăng nhập không hợp lệ', 'UPSTREAM_UNCLASSIFIED', 502);
  }

  // Livewire v2 cần payload.id và phải gộp delta serverMemo/checksum sau từng bước
  const updates = [
    { type: 'syncInput', payload: { id: 'email', name: 'email', value: email } },
    { type: 'syncInput', payload: { id: 'password', name: 'password', value: password } },
    { type: 'callMethod', payload: { id: 'login', method: 'attemptLogin', params: [] } },
  ];

  let payload: LivewireLoginResponse | undefined;
  for (const update of updates) {
    const result = await request(`/livewire/message/${wireName}`, {
      method: 'POST',
      body: JSON.stringify({
        fingerprint: state.fingerprint,
        serverMemo: state.serverMemo,
        updates: [update],
      }),
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-TOKEN': token,
        'X-Livewire': 'true',
        Accept: 'application/json',
        Referer: `${origin}/login`,
      },
    });

    if (!result.response.ok) {
      throw new GimmerstaError(
        'Đăng nhập Gimmersta không thành công',
        'AUTHENTICATION_FAILED',
        503
      );
    }

    try {
      payload = (await result.response.json()) as LivewireLoginResponse;
    } catch {
      throw new GimmerstaError('Phản hồi đăng nhập không hợp lệ', 'AUTHENTICATION_FAILED', 503);
    }

    if (payload.serverMemo?.errors && Object.keys(payload.serverMemo.errors).length) {
      throw new GimmerstaError(
        'Đăng nhập Gimmersta không thành công',
        'AUTHENTICATION_FAILED',
        503
      );
    }
    if (!payload.serverMemo?.checksum) {
      throw new GimmerstaError('Phiên Livewire không hợp lệ', 'AUTHENTICATION_FAILED', 503);
    }

    state.serverMemo = {
      ...state.serverMemo,
      ...payload.serverMemo,
      data: { ...state.serverMemo.data, ...payload.serverMemo.data },
    };
  }

  if (!payload?.effects?.redirect) {
    throw new GimmerstaError(
      'Đăng nhập Gimmersta không thành công',
      'AUTHENTICATION_FAILED',
      503
    );
  }

  const { response: probe, url } = await request('/start');
  if (!probe.ok || new URL(url).pathname === '/login') {
    throw new GimmerstaError(
      'Đăng nhập Gimmersta không thành công',
      'AUTHENTICATION_FAILED',
      503
    );
  }
  await probe.body?.cancel();
}
