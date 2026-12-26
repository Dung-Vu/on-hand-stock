import http from 'node:http';
import type { AddressInfo } from 'node:net';
import bcrypt from 'bcrypt';
import express from 'express';
import type { StockItem } from '../../../shared/catalog.ts';
import type { LoginResponse } from '../../../shared/stocktake.ts';
import { createAuthMiddleware } from '../auth/middleware.ts';
import { createAuthRouter } from '../auth/routes.ts';
import { createAuthService } from '../auth/service.ts';
import type { CatalogService, CatalogSnapshot } from '../catalog/service.ts';
import { createMigrator, runMigrations } from '../db/migrate.ts';
import { createTestDb } from '../db/pglite-helper.ts';
import { createStocktakeRouter } from './routes.ts';
import { createStocktakeService } from './service.ts';

export function sampleItem(
  overrides: Partial<StockItem> & { productId: number; name: string }
): StockItem {
  const warehouse = overrides.warehouse ?? 'BONAP';
  const category = overrides.category ?? 'GDT / JP';
  return {
    key: `${warehouse}|${category}|${overrides.productId}`,
    company: 'bonario',
    warehouse,
    category,
    unit: 'Roll',
    onHand: 10,
    available: 10,
    incoming: null,
    lots: [],
    discontinued: false,
    status: 'in',
    ...overrides,
  };
}

export async function setupStocktakeServer() {
  const db = await createTestDb();
  await runMigrations(db);
  const ensureMigrated = createMigrator(db);

  let catalogItems: StockItem[] = [
    sampleItem({ productId: 101, name: 'DEMO-BON-A', company: 'bonario', onHand: 10 }),
    sampleItem({ productId: 102, name: 'DEMO-ORD-B', company: 'ordinaire', onHand: 20, unit: 'm' }),
    sampleItem({ productId: 103, name: 'DEMO-ZERO-C', onHand: 0, available: 0, status: 'out' }),
    sampleItem({ productId: 104, name: 'DEMO-OTHER-WH', warehouse: 'ORDAP', onHand: 5 }),
  ];
  let displayOnlyItems: StockItem[] = [];
  let catalogMode: 'ok' | 'stale' | 'throw' = 'ok';
  let catalogFetchedAt: string | null = null;
  const seenMaxAges: Array<number | undefined> = [];

  const catalogService: CatalogService = {
    async getCatalog(options): Promise<CatalogSnapshot> {
      seenMaxAges.push(options?.maxAgeMs);
      if (catalogMode === 'throw') throw new Error('Odoo offline');
      return {
        items: catalogItems,
        displayOnlyItems,
        fetchedAt: catalogFetchedAt ?? new Date().toISOString(),
        stale: catalogMode === 'stale',
      };
    },
  };

  const authService = createAuthService({ db, jwtSecret: 'stocktake-secret', saltRounds: 4 });
  const authMiddleware = createAuthMiddleware(authService, ensureMigrated);
  const stocktakeService = createStocktakeService({ db, catalogService, warn: () => {} });

  const adminHash = await bcrypt.hash('AdminPass123', 4);
  const counterHash = await bcrypt.hash('CounterPass1', 4);
  await db.query(
    `INSERT INTO users (username, password_hash, role, is_active) VALUES ($1, $2, 'admin', true), ($3, $4, 'counter', true)`,
    ['admin01', adminHash, 'counter01', counterHash]
  );

  const app = express();
  app.use(express.json());
  app.use('/api/auth', createAuthRouter({ authService, authMiddleware, ensureMigrated }));
  app.use('/api/stocktake', createStocktakeRouter({ stocktakeService, authMiddleware, ensureMigrated }));

  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  async function tokenFor(username: string, password: string): Promise<string> {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    return ((await res.json()) as LoginResponse).token;
  }

  return {
    db,
    baseUrl,
    tokenFor,
    seenMaxAges,
    setCatalogItems(items: StockItem[]) {
      catalogItems = items;
    },
    setDisplayOnlyItems(items: StockItem[]) {
      displayOnlyItems = items;
    },
    setCatalogMode(mode: 'ok' | 'stale' | 'throw') {
      catalogMode = mode;
    },
    setCatalogFetchedAt(iso: string | null) {
      catalogFetchedAt = iso;
    },
    async close() {
      await new Promise<void>((resolve, reject) =>
        server.close(err => (err ? reject(err) : resolve()))
      );
      await db.close();
    },
  };
}
