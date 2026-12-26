import type { CatalogResponse, StockItem } from '../../../shared/catalog.ts';
import type { OdooClient } from '../odoo/client.ts';
import { MemoryCache } from '../lib/cache.ts';
import { buildCatalog, type RawIncomingMove, type RawStockQuant } from './build.ts';
import {
  INCOMING_LOCATION_IDS,
  WAREHOUSE_LOCATION_IDS,
  isFabricProductName,
} from './rules.ts';

interface OdooMoveRecord {
  product_id: [number, string] | false;
  location_dest_id: [number, string] | false;
  product_qty: number;
  product_uom: [number, string] | false;
  state: string;
  date: string | false;
}

interface OdooProductCompany {
  id: number;
  company_id: [number, string] | false;
}

export interface CatalogServiceDeps {
  odoo: OdooClient;
  monitorVariantIds?: readonly number[];
  ttlMs?: number;
  maxStaleMs?: number;
  refreshCooldownMs?: number;
  companyChunkSize?: number;
  now?: () => number;
  warn?: (message: string) => void;
}

/** Bản dùng trong server; route chỉ gửi phần CatalogResponse ra ngoài. */
export interface CatalogSnapshot extends CatalogResponse {
  displayOnlyItems: StockItem[];
}

export interface CatalogService {
  getCatalog(options?: { forceRefresh?: boolean; maxAgeMs?: number }): Promise<CatalogSnapshot>;
}

const DEFAULT_REFRESH_COOLDOWN_MS = 15_000;
const COMPANY_CHUNK_SIZE = 5000;
const COMPANY_MAX_CONCURRENCY = 3;

function extractProductId(value: readonly [number, string] | number): number {
  return typeof value === 'number' ? value : value[0];
}

export function createCatalogService(deps: CatalogServiceDeps): CatalogService {
  const now = deps.now ?? (() => Date.now());
  const warn = deps.warn ?? ((message: string) => console.warn(message));
  const refreshCooldownMs = deps.refreshCooldownMs ?? DEFAULT_REFRESH_COOLDOWN_MS;
  const companyChunkSize = deps.companyChunkSize ?? COMPANY_CHUNK_SIZE;
  const monitorIds = deps.monitorVariantIds ?? [];

  const cache = new MemoryCache<Pick<CatalogSnapshot, 'items' | 'displayOnlyItems'>>({
    ttlMs: deps.ttlMs,
    maxStaleMs: deps.maxStaleMs,
    now,
  });

  let lastOdooFetchAt: number | null = null;
  const lastKnownCompanyMap = new Map<number, { id: number | null; name: string }>();

  async function fetchCompanyMap(
    productIds: readonly number[]
  ): Promise<Map<number, { id: number | null; name: string; unknown: boolean }>> {
    const uniqueIds = Array.from(new Set(productIds));
    const map = new Map<number, { id: number | null; name: string; unknown: boolean }>();
    if (uniqueIds.length === 0) return map;

    const missingIds: number[] = [];
    const chunks: number[][] = [];
    for (let i = 0; i < uniqueIds.length; i += companyChunkSize) {
      chunks.push(uniqueIds.slice(i, i + companyChunkSize));
    }

    async function fetchChunk(chunk: number[]): Promise<void> {
      // Truyền active_test: false để tra đủ công ty cho cả sản phẩm đã lưu trữ vẫn còn tồn
      const products = await deps.odoo.searchRead<OdooProductCompany>(
        'product.product',
        [['id', 'in', chunk]],
        { fields: ['id', 'company_id'], limit: chunk.length, context: { active_test: false } }
      );
      const byId = new Map<number, { id: number | null; name: string }>();
      for (const product of products) {
        const company = Array.isArray(product.company_id) ? product.company_id : null;
        byId.set(product.id, {
          id: company ? company[0] : null,
          name: company ? company[1] : '',
        });
      }
      for (const id of chunk) {
        const resolved = byId.get(id);
        if (resolved) {
          map.set(id, { ...resolved, unknown: false });
          lastKnownCompanyMap.set(id, resolved);
        } else {
          missingIds.push(id);
          const fallback = lastKnownCompanyMap.get(id);
          map.set(
            id,
            fallback ? { ...fallback, unknown: false } : { id: null, name: '', unknown: true }
          );
        }
      }
    }

    try {
      // Chạy song song tối đa 3 lượt nếu danh sách sản phẩm vượt quá một chunk 5000 ID
      let cursor = 0;
      const workerCount = Math.min(COMPANY_MAX_CONCURRENCY, chunks.length);
      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (cursor < chunks.length) {
            const chunk = chunks[cursor++];
            if (chunk) await fetchChunk(chunk);
          }
        })
      );
      if (missingIds.length > 0) {
        warn(
          `[Catalog] Odoo không trả về thông tin công ty cho ${missingIds.length} sản phẩm (dùng bản đồ cũ nếu có)`
        );
      }
    } catch (error) {
      const unknownIds = uniqueIds.filter(id => !lastKnownCompanyMap.has(id));
      if (unknownIds.length > 0) {
        // Không để sản phẩm chưa rõ công ty rơi nhầm về Bonario; ném lỗi để cache trả bản cũ stale
        throw error;
      }
      for (const id of uniqueIds) {
        map.set(id, { ...lastKnownCompanyMap.get(id)!, unknown: false });
      }
      const detail = error instanceof Error ? error.message : String(error);
      warn(`[Catalog] Lỗi tra công ty từ Odoo, dùng lại bản đồ công ty gần nhất: ${detail}`);
    }

    return map;
  }

  async function loadFromOdoo(): Promise<Pick<CatalogSnapshot, 'items' | 'displayOnlyItems'>> {
    lastOdooFetchAt = now();

    const [rawStock, rawMoves, taggedDiscontinued] = await Promise.all([
      deps.odoo.searchRead<RawStockQuant>(
        'stock.quant',
        [
          ['location_id', 'in', [...WAREHOUSE_LOCATION_IDS]],
          ['quantity', '>', 0],
        ],
        {
          fields: [
            'product_id', 'location_id', 'quantity', 'available_quantity',
            'lot_id', 'package_id', 'owner_id', 'product_categ_id', 'product_uom_id',
          ],
          order: 'product_id asc',
          limit: 100000,
        }
      ),
      deps.odoo.searchRead<OdooMoveRecord>(
        'stock.move',
        [
          ['location_dest_id', 'in', [...INCOMING_LOCATION_IDS]],
          ['state', 'in', ['assigned', 'waiting', 'confirmed']],
          ['product_qty', '>', 0],
        ],
        {
          fields: ['product_id', 'location_dest_id', 'product_qty', 'product_uom', 'state', 'date'],
          order: 'product_id asc, date asc',
          limit: 100000,
        }
      ),
      deps.odoo.searchRead<{ id: number }>(
        'product.product',
        [['product_tag_ids.name', '=', 'Discontinued']],
        { fields: ['id'], limit: 100000, context: { active_test: false } }
      ),
    ]);

    const filteredIncoming: RawIncomingMove[] = rawMoves
      .filter(move => Array.isArray(move.product_id) && isFabricProductName(move.product_id[1]))
      .map(move => ({
        product_id: move.product_id as [number, string],
        incoming_qty: move.product_qty,
        incoming_date: move.date || null,
        product_uom: move.product_uom,
      }));

    const productIds = [
      ...rawStock.map(row => extractProductId(row.product_id)),
      ...filteredIncoming.map(row => extractProductId(row.product_id)),
    ];
    const companyMap = await fetchCompanyMap(productIds);

    const attachCompany = <T extends { product_id: readonly [number, string] | number }>(row: T) => {
      const company = companyMap.get(extractProductId(row.product_id));
      return {
        ...row,
        product_company_id: company?.id ?? null,
        product_company_name: company?.name ?? '',
        product_company_unknown: company?.unknown ?? false,
      };
    };

    const discontinuedIds = new Set<number>(taggedDiscontinued.map(product => product.id));
    for (const id of monitorIds) discontinuedIds.add(id);

    const { items, displayOnlyItems, unmatchedCount } = buildCatalog({
      stock: rawStock.map(attachCompany),
      incoming: filteredIncoming.map(attachCompany),
      discontinuedIds,
    });

    if (unmatchedCount > 0) {
      warn(`[Catalog] Bỏ qua ${unmatchedCount} sản phẩm không thuộc công ty nào`);
    }

    return { items, displayOnlyItems };
  }

  return {
    async getCatalog(
      options: { forceRefresh?: boolean; maxAgeMs?: number } = {}
    ): Promise<CatalogSnapshot> {
      const forceRefresh = Boolean(options.forceRefresh);
      if (forceRefresh && lastOdooFetchAt !== null && now() - lastOdooFetchAt < refreshCooldownMs) {
        const cached = cache.peek();
        if (cached) {
          return { ...cached.value, fetchedAt: cached.fetchedAt, stale: cached.stale };
        }
      }

      const snapshot = await cache.getOrFetch(loadFromOdoo, {
        forceRefresh,
        maxAgeMs: options.maxAgeMs,
      });
      return {
        ...snapshot.value,
        fetchedAt: snapshot.fetchedAt,
        stale: snapshot.stale,
      };
    },
  };
}
