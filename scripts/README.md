# Scripts

Chạy từ thư mục gốc của repo.

| Lệnh | Mục đích |
| --- | --- |
| `node scripts/verify-golden.ts <dir>` | Đối chiếu kết quả `server/src/catalog/build.ts` từng trường một với bộ dữ liệu golden (`raw-stock.json`, `raw-incoming.json`, `raw-discontinued-products.json`, `expected.json`). |

Dữ liệu trong thư mục `golden/` chứa tồn kho thật nên không commit lên repo.
