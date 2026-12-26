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
  now?: () => number;
  warn?: (message: string) => void;
}

export interface CatalogService {
  getCatalog(options?: { forceRefresh?: boolean; maxAgeMs?: number }): Promise<CatalogResponse>;
}

const DEFAULT_REFRESH_COOLDOWN_MS = 15_000;
const COMPANY_CHUNK_SIZE = 1000;

function extractProductId(value: readonly [number, string] | number): number {
  return typeof value === 'number' ? value : value[0];
}

export function createCatalogService(deps: CatalogServiceDeps): CatalogService {
  const now = deps.now ?? (() => Date.now());
  const warn = deps.warn ?? ((message: string) => console.warn(message));
  const refreshCooldownMs = deps.refreshCooldownMs ?? DEFAULT_REFRESH_COOLDOWN_MS;
  const monitorIds = deps.monitorVariantIds ?? [];

  const cache = new MemoryCache<StockItem[]>({
    ttlMs: deps.ttlMs,
    maxStaleMs: deps.maxStaleMs,
    now,
  });

  let lastOdooFetchAt: number | null = null;

  async function fetchCompanyMap(
    productIds: readonly number[]
  ): Promise<Map<number, { id: number | null; name: string }>> {
    const uniqueIds = Array.from(new Set(productIds));
    const map = new Map<number, { id: number | null; name: string }>();
    if (uniqueIds.length === 0) return map;

    try {
      for (let i = 0; i < uniqueIds.length; i += COMPANY_CHUNK_SIZE) {
        const chunk = uniqueIds.slice(i, i + COMPANY_CHUNK_SIZE);
        const products = await deps.odoo.searchRead<OdooProductCompany>(
          'product.product',
          [['id', 'in', chunk]],
          { fields: ['id', 'company_id'], limit: chunk.length }
        );
        for (const product of products) {
          const company = Array.isArray(product.company_id) ? product.company_id : null;
          map.set(product.id, {
            id: company ? company[0] : null,
            name: company ? company[1] : '',
          });
        }
      }
    } catch (error) {
      // Tra công ty là bước phụ, lỗi tạm thời không nên làm hỏng cả danh mục khi đa số khớp theo tiền tố nhóm
      const detail = error instanceof Error ? error.message : String(error);
      warn(`[Catalog] Không lấy được thông tin công ty từ Odoo, tiếp tục theo nhóm/tên: ${detail}`);
    }

    return map;
  }

  async function loadFromOdoo(): Promise<StockItem[]> {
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
            'product_id',
            'location_id',
            'quantity',
            'available_quantity',
            'lot_id',
            'package_id',
            'owner_id',
            'product_categ_id',
            'product_uom_id',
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
          fields: [
            'product_id',
            'location_dest_id',
            'product_qty',
            'product_uom',
            'state',
            'date',
          ],
          order: 'product_id asc, date asc',
          limit: 100000,
        }
      ),
      deps.odoo.searchRead<{ id: number }>(
        'product.product',
        [['product_tag_ids.name', '=', 'Discontinued']],
        { fields: ['id'], limit: 100000 }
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

    const enrichedStock: RawStockQuant[] = rawStock.map(row => {
      const company = companyMap.get(extractProductId(row.product_id));
      return {
        ...row,
        product_company_id: company?.id ?? null,
        product_company_name: company?.name ?? '',
      };
    });

    const enrichedIncoming: RawIncomingMove[] = filteredIncoming.map(row => {
      const company = companyMap.get(extractProductId(row.product_id));
      return {
        ...row,
        product_company_id: company?.id ?? null,
        product_company_name: company?.name ?? '',
      };
    });

    const discontinuedIds = new Set<number>(taggedDiscontinued.map(product => product.id));
    for (const id of monitorIds) discontinuedIds.add(id);

    const { items, unmatchedCount } = buildCatalog({
      stock: enrichedStock,
      incoming: enrichedIncoming,
      discontinuedIds,
    });

    if (unmatchedCount > 0) {
      warn(`[Catalog] Bỏ qua ${unmatchedCount} sản phẩm không thuộc công ty nào`);
    }

    return items;
  }

  return {
    async getCatalog(
      options: { forceRefresh?: boolean; maxAgeMs?: number } = {}
    ): Promise<CatalogResponse> {
      const forceRefresh = Boolean(options.forceRefresh);
      if (forceRefresh && lastOdooFetchAt !== null && now() - lastOdooFetchAt < refreshCooldownMs) {
        const cached = cache.peek();
        if (cached) {
          return { items: cached.value, fetchedAt: cached.fetchedAt, stale: cached.stale };
        }
      }

      const snapshot = await cache.getOrFetch(loadFromOdoo, {
        forceRefresh,
        maxAgeMs: options.maxAgeMs,
      });
      return {
        items: snapshot.value,
        fetchedAt: snapshot.fetchedAt,
        stale: snapshot.stale,
      };
    },
  };
}
