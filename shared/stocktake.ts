// Hợp đồng đăng nhập + kiểm kho giữa server và web. Mọi API ở đây (trừ login) cần header Authorization: Bearer <token>.
import type { CompanyKey } from './catalog.ts';

export type Role = 'admin' | 'counter';

export interface User {
  id: number;
  username: string;
  role: Role;
  active: boolean;
  lastLoginAt: string | null;
}

/** POST /api/auth/login {username, password}. GET /api/auth/me trả User. */
export interface LoginResponse {
  token: string;
  user: User;
}

// Quản lý tài khoản, chỉ admin:
// GET /api/auth/users -> User[]; POST {username, password, role} -> User;
// PATCH /api/auth/users/:id {password?, role?, active?} -> User

/** locked: đã chốt, không ai sửa được cho tới khi admin mở lại */
export type SheetStatus = 'counting' | 'locked';

export interface SheetSummary {
  id: number;
  /** YYYY-MM */
  month: string;
  /** Tên kho như StockItem.warehouse */
  warehouse: string;
  status: SheetStatus;
  total: number;
  counted: number;
  different: number;
  createdBy: string;
  createdAt: string;
  lockedBy: string | null;
  lockedAt: string | null;
}

export interface SheetLine {
  productId: number;
  name: string;
  category: string;
  company: CompanyKey;
  unit: string;
  /** Chưa đếm: tồn lúc lập phiếu. Đã đếm: tồn trên Odoo đúng lúc đếm. */
  systemQty: number;
  countedQty: number | null;
  /** countedQty - systemQty; null khi chưa đếm */
  difference: number | null;
  note: string;
  countedBy: string | null;
  countedAt: string | null;
}

export interface Sheet extends SheetSummary {
  lines: SheetLine[];
}

// GET    /api/stocktake/sheets                       -> SheetSummary[] (mới nhất trước)
// POST   /api/stocktake/sheets {month, warehouse}    -> Sheet; đã có thì trả phiếu cũ
// GET    /api/stocktake/sheets/:id                   -> Sheet
// PUT    /api/stocktake/sheets/:id/lines/:productId {countedQty, note} -> SheetLine; phiếu đã chốt: 409 SHEET_LOCKED
// POST   /api/stocktake/sheets/:id/lock              -> SheetSummary
// POST   /api/stocktake/sheets/:id/unlock            -> SheetSummary, chỉ admin
// DELETE /api/stocktake/sheets/:id                   -> 204, chỉ admin
// Lỗi luôn theo dạng ApiError trong catalog.ts. 401: UNAUTHENTICATED, 403: FORBIDDEN.
