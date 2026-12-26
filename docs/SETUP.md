# Setup

Hướng dẫn cấu hình biến môi trường, cơ sở dữ liệu, đăng nhập và kiểm kho.

## Biến môi trường

Sao chép `server/.env.example` thành `server/.env` khi chạy dev, hoặc `server/.env.production` khi chạy Docker:

```env
PORT=4001
DATABASE_URL=postgresql://bonario:<POSTGRES_PASSWORD>@localhost:5432/bonario_stock
JWT_SECRET=<JWT_SECRET>

ODOO_URL=https://bonario-vietnam.odoo.com
ODOO_DB=bonario-vietnam
ODOO_USER_ID=<ODOO_USER_ID>
ODOO_API_KEY=<ODOO_API_KEY>
```

Tuỳ chọn cho nhà cung cấp: `ARTE_EMAIL`, `ARTE_PASSWORD`, `GIMMERSTA_EMAIL`, `GIMMERSTA_PASSWORD`, `MONITOR_VARIANT_IDS`.

## Lược đồ DB & tạo tài khoản quản trị

`server/src/db/schema.sql` tự chạy khi server khởi động (an toàn chạy lặp lại nhiều lần và tương thích ngược với dữ liệu prod cũ). Nếu Postgres tạm thời chưa sẵn sàng, `/api/catalog` và `/api/health` vẫn hoạt động bình thường, còn API kiểm kho trả 503 cho đến khi DB lên lại.

Tạo tài khoản admin:

```bash
cd server
node scripts/create-admin.ts --username <tên> --password <mật-khẩu-từ-8-ký-tự>
```

Hoặc truyền qua biến môi trường `ADMIN_USERNAME` và `ADMIN_PASSWORD`.

## Xác thực & phân quyền

- Mọi API dưới `/api/auth` (trừ `POST /api/auth/login`) và `/api/stocktake` yêu cầu header `Authorization: Bearer <token>`.
- Người dùng đã đăng nhập có thể lập phiếu, đếm và chốt phiếu (`lock`).
- Chỉ `admin` được mở khoá phiếu (`unlock`), xoá phiếu (`DELETE`), và tạo/cập nhật tài khoản.
- Đổi mật khẩu hoặc khoá tài khoản làm hết hiệu lực ngay lập tức mọi token đã cấp trước đó.

Không đưa mật khẩu hoặc file `.env*` thật vào Git.
