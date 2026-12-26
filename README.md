# Bonario Stock

App nội bộ tra cứu tồn kho Bonario và Ordinaire đọc từ Odoo, kèm tra tồn nhà cung cấp ARTE và Gimmersta.

## Cấu trúc workspace

- `shared/` — hợp đồng dữ liệu dùng chung (`shared/catalog.ts`).
- `server/` — Express 5 API chạy thẳng TypeScript trên Node 22 (không bước build), xác thực env bằng Zod, đệm RAM 5 phút (trả số cũ tối đa 30 phút khi Odoo lỗi).
- `web/` — giao diện frontend (cùng origin qua Vite proxy / nginx).

## API chính

- `GET /api/catalog` — toàn bộ tồn kho 2 công ty theo `CatalogResponse`. Thêm `?refresh=1` để bỏ qua đệm (tối đa 1 lần gọi Odoo mỗi 15 giây toàn hệ thống).
- `GET /api/arte/batches?reference=...` — tra danh sách lô hàng ARTE.
- `POST /api/arte/check` — kiểm tra tồn kho ARTE theo mã, lô, số lượng.
- `GET /api/gimmersta/stock?product=...` — tra tồn kho Gimmersta.
- `GET /api/health` — trả `{"status":"ok"}`.

## Chạy dev

Yêu cầu Node 22+ và pnpm 11.5.1.

```bash
pnpm install
cp server/.env.example server/.env
# Điền ODOO_URL, ODOO_DB, ODOO_USER_ID, ODOO_API_KEY vào server/.env
pnpm dev
```

Kiểm tra chất lượng:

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

- [Setup môi trường & legacy stocktake](./docs/SETUP.md)
- [Scripts](./scripts/README.md)
