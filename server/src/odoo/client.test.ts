import { describe, expect, it } from 'vitest';
import { createOdooClient, OdooError } from './client.ts';

const config = {
  endpoint: 'https://demo.odoo.local/jsonrpc',
  database: 'demo-db',
  userId: 7,
  apiKey: 'secret-key',
};

describe('createOdooClient', () => {
  it('gửi đúng JSON-RPC payload và trả mảng kết quả', async () => {
    let capturedBody = '';
    const client = createOdooClient(config, {
      retryDelayMs: 0,
      fetchFn: async (_url, init) => {
        capturedBody = String(init?.body ?? '');
        return Response.json({ jsonrpc: '2.0', id: 1, result: [{ id: 10, name: 'SKU-1' }] });
      },
    });

    const rows = await client.searchRead<{ id: number; name: string }>(
      'stock.quant',
      [['quantity', '>', 0]],
      { fields: ['id', 'name'], limit: 50, order: 'id asc' }
    );

    expect(rows).toEqual([{ id: 10, name: 'SKU-1' }]);
    const parsed = JSON.parse(capturedBody);
    expect(parsed.params.args).toEqual([
      'demo-db',
      7,
      'secret-key',
      'stock.quant',
      'search_read',
      [[['quantity', '>', 0]]],
      { fields: ['id', 'name'], order: 'id asc', limit: 50 },
    ]);
  });

  it('retry đúng 1 lần khi gặp 429, 5xx hoặc lỗi mạng', async () => {
    for (const mode of ['429', '503', 'network'] as const) {
      let attempts = 0;
      const client = createOdooClient(config, {
        retryDelayMs: 0,
        fetchFn: async () => {
          attempts++;
          if (attempts === 1) {
            if (mode === 'network') throw new TypeError('socket hang up');
            return new Response('temporary error', { status: Number(mode) });
          }
          return Response.json({ result: [{ id: 1 }] });
        },
      });

      const rows = await client.searchRead('product.product', []);
      expect(rows).toEqual([{ id: 1 }]);
      expect(attempts).toBe(2);
    }
  });

  it('không retry quá 1 lần khi lỗi kéo dài và không retry khi gặp 400 hoặc RPC error', async () => {
    let attempts500 = 0;
    const client500 = createOdooClient(config, {
      retryDelayMs: 0,
      fetchFn: async () => {
        attempts500++;
        return new Response('boom', { status: 502 });
      },
    });
    await expect(client500.searchRead('stock.quant', [])).rejects.toMatchObject({
      name: 'OdooError',
      code: 'ODOO_HTTP_ERROR',
      status: 502,
    });
    expect(attempts500).toBe(2);

    let attempts400 = 0;
    const client400 = createOdooClient(config, {
      retryDelayMs: 0,
      fetchFn: async () => {
        attempts400++;
        return new Response('bad request', { status: 400 });
      },
    });
    await expect(client400.searchRead('stock.quant', [])).rejects.toBeInstanceOf(OdooError);
    expect(attempts400).toBe(1);

    let attemptsRpc = 0;
    const clientRpc = createOdooClient(config, {
      retryDelayMs: 0,
      fetchFn: async () => {
        attemptsRpc++;
        return Response.json({ error: { message: 'Access denied' } });
      },
    });
    await expect(clientRpc.searchRead('stock.quant', [])).rejects.toMatchObject({
      code: 'ODOO_RPC_ERROR',
    });
    expect(attemptsRpc).toBe(1);
  });

  it('ném ODOO_TIMEOUT khi vượt quá timeout', async () => {
    let attempts = 0;
    const client = createOdooClient(config, {
      timeoutMs: 25,
      retryDelayMs: 0,
      fetchFn: (_url, init) =>
        new Promise((_resolve, reject) => {
          attempts++;
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
    });

    await expect(client.searchRead('stock.quant', [])).rejects.toMatchObject({
      code: 'ODOO_TIMEOUT',
    });
    expect(attempts).toBe(2);
  });

  it('áp dụng timeout bao gồm cả giai đoạn đọc response body', async () => {
    let attempts = 0;
    const client = createOdooClient(config, {
      timeoutMs: 30,
      retryDelayMs: 0,
      fetchFn: async () => {
        attempts++;
        return {
          ok: true,
          status: 200,
          text: () => new Promise<string>(() => {}),
          json: () => new Promise<unknown>(() => {}),
        } as unknown as Response;
      },
    });

    await expect(client.searchRead('stock.quant', [])).rejects.toMatchObject({
      code: 'ODOO_TIMEOUT',
    });
    expect(attempts).toBe(2);
  });
});
