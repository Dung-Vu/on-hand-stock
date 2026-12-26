# Bonario Stock

App nội bộ tra cứu tồn kho Bonario & Ordinaire đọc từ Odoo, kiểm kho theo phiếu trên PostgreSQL, và tra tồn nhà cung cấp ARTE, Gimmersta.

## Cấu trúc workspace

- `shared/` — hợp đồng dữ liệu dùng chung (`shared/catalog.ts`, `shared/stocktake.ts`).
- `server/` — Express 5 API chạy thẳng TypeScript trên Node 22 (không bước build), Zod env, đệm RAM 5 phút (stale tối đa 30 phút), tự migrate `server/src/db/schema.sql` khi khởi động.
- `web/` — giao diện frontend (cùng origin qua Vite proxy / nginx).

## API chính

- `GET /api/catalog` — tồn kho 2 công ty (`CatalogResponse`); `?refresh=1` bỏ qua đệm (tối đa 1 lần gọi Odoo mỗi 15 giây toàn hệ thống).
- `POST /api/auth/login`, `GET /api/auth/me`, `GET|POST /api/auth/users`, `PATCH /api/auth/users/:id` — đăng nhập JWT Bearer và quản lý tài khoản (admin).
- `GET|POST /api/stocktake/sheets`, `GET|DELETE /api/stocktake/sheets/:id`, `POST /api/stocktake/sheets/:id/refresh`, `PUT /api/stocktake/sheets/:id/lines/:productId`, `POST /api/stocktake/sheets/:id/{lock,unlock}` — kiểm kho theo phiếu.
- `GET /api/arte/batches`, `POST /api/arte/check`, `GET /api/gimmersta/stock` — tra tồn nhà cung cấp.
- `GET /api/health` — trả `{"status":"ok"}`.

## Chạy dev

Yêu cầu Node 22+ và pnpm 11.5.1.

```bash
pnpm install
cp server/.env.example server/.env
# Điền DATABASE_URL, JWT_SECRET, ODOO_URL, ODOO_DB, ODOO_USER_ID, ODOO_API_KEY vào server/.env
pnpm dev
```

Tạo tài khoản admin đầu tiên:

```bash
cd server
node scripts/create-admin.ts --username <tên> --password <mật-khẩu-từ-8-ký-tự>
```

Kiểm tra chất lượng (test DB chạy trong RAM bằng PGlite, không cần Docker):

```bash
pnpm typecheck
pnpm test
```

## Chạy Docker

```bash
cp server/.env.example server/.env.production
docker compose up -d --build
```

## Tài liệu thêm

- [Setup môi trường, auth & stocktake](./docs/SETUP.md)
- [Scripts](./scripts/README.md)
