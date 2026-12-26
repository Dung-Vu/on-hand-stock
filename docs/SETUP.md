# Setup

Hướng dẫn cấu hình biến môi trường cho backend và phần kiểm kho legacy (Postgres).

## Biến môi trường

Sao chép `server/.env.example` thành `server/.env` khi chạy dev, hoặc `server/.env.production` khi chạy Docker:

```env
PORT=4001
ODOO_URL=https://bonario-vietnam.odoo.com
ODOO_DB=bonario-vietnam
ODOO_USER_ID=<ODOO_USER_ID>
ODOO_API_KEY=<ODOO_API_KEY>
```

Tuỳ chọn cho nhà cung cấp: `ARTE_EMAIL`, `ARTE_PASSWORD`, `GIMMERSTA_EMAIL`, `GIMMERSTA_PASSWORD`, `MONITOR_VARIANT_IDS`.

## Legacy stocktake (Postgres)

Các route `/api/auth` và `/api/stocktake` nằm trong `server/legacy-stocktake/` và chỉ được nạp khi có biến `DATABASE_URL` (kèm `JWT_SECRET`).

Khởi tạo schema:

```bash
cd server
pnpm run db:init
```

Tạo tài khoản admin ban đầu (đọc `server/.env`):

```bash
cd server
ADMIN_PASSWORD=<ADMIN_PASSWORD> pnpm run seed
```

Không đưa mật khẩu hoặc file `.env*` thật vào Git.
