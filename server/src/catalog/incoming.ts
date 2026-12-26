import { FABRIC_LOCATION_IDS, isFabricProductName, toVietnamDate } from './rules.ts';
import {
  extractCompanyName,
  tupleId,
  tupleName,
  type NormalizedRow,
  type RawIncomingMove,
} from './types.ts';

interface AggregatedIncoming {
  productId: number;
  productName: string;
  incomingQty: number;
  incomingDate: string | null;
  unit: string;
  companyName: string;
  companyUnknown: boolean;
}

/**
 * Chiếu hàng đang về vào đúng sản phẩm trong Kho Vải hoặc tạo dòng Vải Incoming khi chưa có tồn.
 */
export function buildIncomingRows(
  incoming: readonly RawIncomingMove[],
  stockRows: readonly NormalizedRow[]
): NormalizedRow[] {
  const incomingByProduct = new Map<number, AggregatedIncoming>();

  for (const item of incoming) {
    const productId = tupleId(item.product_id);
    if (productId == null) continue;

    const qty = item.incoming_qty || 0;
    const date = toVietnamDate(item.incoming_date);
    const existing = incomingByProduct.get(productId);

    if (!existing) {
      incomingByProduct.set(productId, {
        productId,
        productName:
          typeof item.product_id === 'number'
            ? String(productId)
            : item.product_id[1] || String(productId),
        incomingQty: qty,
        incomingDate: date,
        unit: tupleName(item.product_uom, ''),
        companyName: extractCompanyName(item),
        companyUnknown: Boolean(item.product_company_unknown),
      });
    } else if (date && existing.incomingDate) {
      if (date < existing.incomingDate) {
        existing.incomingQty = qty;
        existing.incomingDate = date;
      } else if (date === existing.incomingDate) {
        existing.incomingQty += qty;
      }
    } else if (date && !existing.incomingDate) {
      existing.incomingQty = qty;
      existing.incomingDate = date;
    } else if (!date && !existing.incomingDate) {
      existing.incomingQty += qty;
    }
  }

  const onhandByFabric = new Map<string, NormalizedRow>();
  for (const row of stockRows) {
    if (typeof row.locationId === 'number' && FABRIC_LOCATION_IDS.has(row.locationId)) {
      onhandByFabric.set(`${row.productId}_${row.locationId}`, row);
    }
  }

  const merged: NormalizedRow[] = [];
  const attachedProducts = new Set<number>();

  // Mỗi sản phẩm trong Kho Vải chỉ gắn đợt đang về một lần để tránh cộng đôi giữa nhiều vị trí
  for (const row of onhandByFabric.values()) {
    const inc = incomingByProduct.get(row.productId);
    if (!inc || attachedProducts.has(row.productId)) continue;
    attachedProducts.add(row.productId);

    merged.push({
      productId: row.productId,
      productName: row.productName,
      locationId: row.locationId,
      quantity: 0,
      availableQuantity: 0,
      incomingQty: inc.incomingQty,
      incomingDate: inc.incomingDate,
      lotName: null,
      rawCategory: row.rawCategory,
      unit: row.unit,
      companyName: row.companyName,
      companyUnknown: row.companyUnknown,
    });
  }

  for (const [productId, inc] of incomingByProduct) {
    const inFabric =
      onhandByFabric.has(`${productId}_217`) ||
      onhandByFabric.has(`${productId}_324`) ||
      onhandByFabric.has(`${productId}_184`) ||
      onhandByFabric.has(`${productId}_325`);
    if (inFabric || !isFabricProductName(inc.productName)) continue;

    merged.push({
      productId,
      productName: inc.productName,
      locationId: 'Incomming',
      quantity: 0,
      availableQuantity: 0,
      incomingQty: inc.incomingQty,
      incomingDate: inc.incomingDate,
      lotName: null,
      rawCategory: 'Vải Incoming',
      unit: inc.unit,
      companyName: inc.companyName,
      companyUnknown: inc.companyUnknown,
    });
  }

  return merged;
}
