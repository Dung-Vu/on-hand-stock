import type { StockItem } from '../../../shared/catalog.ts';
import type { CatalogService } from '../catalog/service.ts';

const COUNT_CATALOG_MAX_AGE_MS = 60_000;

export async function resolveCountSystemQty(
  catalogService: CatalogService,
  warehouse: string,
  productId: number,
  dbSystemQtyAt: string | null,
  warn: (message: string) => void
): Promise<{ qty: number; fetchedAt: string } | undefined> {
  try {
    const catalog = await catalogService.getCatalog({ maxAgeMs: COUNT_CATALOG_MAX_AGE_MS });
    if (catalog.stale) {
      // Dùng số cũ của catalog nếu nó mới hơn mốc system_qty đang lưu trong DB
      const catalogMs = Date.parse(catalog.fetchedAt);
      const dbMs = dbSystemQtyAt ? Date.parse(dbSystemQtyAt) : Number.NaN;
      if (!Number.isFinite(catalogMs) || (Number.isFinite(dbMs) && catalogMs <= dbMs)) {
        return undefined;
      }
    }
    // Tra cả hàng trưng bày: phiếu cũ có món đó mà coi như hết hàng thì chênh lệch sẽ sai
    const item = [...catalog.items, ...catalog.displayOnlyItems].find(
      candidate => candidate.warehouse === warehouse && candidate.productId === productId
    );
    return { qty: item ? item.onHand : 0, fetchedAt: catalog.fetchedAt };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    warn(`[Stocktake] Lỗi lấy tồn mới cho #${productId}, giữ system_qty cũ: ${detail}`);
    return undefined;
  }
}

export async function fetchWarehouseForRefresh(
  catalogService: CatalogService,
  warehouse: string,
  warn: (message: string) => void
): Promise<{
  positiveItems: StockItem[];
  qtyByProduct: Map<number, number>;
  fetchedAt: string;
} | null> {
  try {
    const catalog = await catalogService.getCatalog({ forceRefresh: true });
    if (catalog.stale) return null;

    const positiveItems: StockItem[] = [];
    const qtyByProduct = new Map<number, number>();
    for (const item of catalog.items) {
      if (item.warehouse !== warehouse) continue;
      qtyByProduct.set(item.productId, item.onHand);
      if (item.onHand > 0) positiveItems.push(item);
    }
    // Không thêm hàng trưng bày vào phiếu, nhưng dòng đã có sẵn vẫn giữ đúng tồn thay vì tụt về 0
    for (const item of catalog.displayOnlyItems) {
      if (item.warehouse === warehouse) qtyByProduct.set(item.productId, item.onHand);
    }
    return { positiveItems, qtyByProduct, fetchedAt: catalog.fetchedAt };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    warn(`[Stocktake] Lỗi làm mới phiếu từ Odoo, giữ nguyên phiếu hiện tại: ${detail}`);
    return null;
  }
}
