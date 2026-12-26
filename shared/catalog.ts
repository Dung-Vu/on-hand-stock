// Hợp đồng dữ liệu giữa server và web. Đổi ở đây thì hai bên cùng đổi.

export type CompanyKey = 'bonario' | 'ordinaire';

/**
 * in       còn hàng
 * low      sắp hết: chỉ xét hàng bán theo mét/cuộn (m, m2, Roll, cuộn), còn <= 10 hoặc khả dụng < 30% tồn
 * held     còn trong kho nhưng đã giữ hết cho đơn khác
 * incoming chưa có hàng, đang trên đường về
 * out      hết hàng
 */
export type StockStatus = 'in' | 'low' | 'held' | 'incoming' | 'out';

export interface StockItem {
  /** Duy nhất trong một công ty: `${warehouse}|${category}|${productId}` */
  key: string;
  productId: number;
  name: string;
  company: CompanyKey;
  /** Tên kho đã gộp vị trí, bỏ đuôi "/Stock": BONAP, ORDAP, Kho Vải... */
  warehouse: string;
  /** Đường dẫn nhóm đã bỏ tiền tố công ty: "UPHOLSTERY / SOFA" */
  category: string;
  unit: string;
  onHand: number;
  available: number;
  /** Đợt về gần nhất; date dạng YYYY-MM-DD theo giờ Việt Nam */
  incoming: { qty: number; date: string | null } | null;
  lots: string[];
  discontinued: boolean;
  status: StockStatus;
}

export interface CatalogResponse {
  items: StockItem[];
  /** Thời điểm lấy số từ Odoo (ISO 8601) */
  fetchedAt: string;
  /** true khi Odoo lỗi và đang trả số cũ trong bộ nhớ đệm */
  stale: boolean;
}

export interface ApiError {
  error: { code: string; message: string };
}
