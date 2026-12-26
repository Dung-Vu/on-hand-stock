import { config as loadDotenv } from 'dotenv';
import { createApp } from './app.ts';
import { createAuthMiddleware } from './auth/middleware.ts';
import { createAuthService } from './auth/service.ts';
import { createCatalogService } from './catalog/service.ts';
import { createMigrator } from './db/migrate.ts';
import { createPgPool } from './db/pool.ts';
import { parseEnv } from './env.ts';
import { createOdooClient } from './odoo/client.ts';
import { createStocktakeService } from './stocktake/service.ts';
import { ArteService } from './suppliers/arte/service.ts';
import { GimmerstaService } from './suppliers/gimmersta/service.ts';

loadDotenv();

const env = parseEnv(process.env);
const db = createPgPool(env.databaseUrl);
const ensureMigrated = createMigrator(db);

// Áp lược đồ khi khởi động; nếu DB tạm thời chưa sẵn sàng vẫn mở cổng để /api/catalog hoạt động
try {
  await ensureMigrated();
} catch (error) {
  const detail = error instanceof Error ? error.message : String(error);
  console.warn(`[DB] Chưa thể chạy migrate lúc khởi động, sẽ thử lại khi cần: ${detail}`);
}

const odoo = createOdooClient(env.odoo);
const catalogService = createCatalogService({
  odoo,
  monitorVariantIds: env.monitorVariantIds,
});
const arteService = new ArteService(env.arte);
const gimmerstaService = new GimmerstaService(env.gimmersta);
const authService = createAuthService({ db, jwtSecret: env.jwtSecret });
const authMiddleware = createAuthMiddleware(authService, ensureMigrated);
const stocktakeService = createStocktakeService({ db, catalogService });

const app = createApp({
  catalogService,
  arteService,
  gimmerstaService,
  authService,
  authMiddleware,
  stocktakeService,
  ensureMigrated,
  enableRequestLog: env.nodeEnv !== 'test',
});

const server = app.listen(env.port, () => {
  console.log(`[Server] Sẵn sàng tại cổng ${env.port}`);
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[Server] Nhận tín hiệu ${signal}, đang dừng...`);
  server.close(async err => {
    try {
      await db.close();
    } catch {
      // Bỏ qua lỗi khi đóng pool lúc tắt tiến trình
    }
    if (err) {
      console.error(`[Server] Lỗi khi đóng HTTP server: ${err.message}`);
      process.exit(1);
    }
    process.exit(0);
  });

  // Phòng kết nối keep-alive bị treo khiến container dừng quá chậm khi deploy
  setTimeout(() => {
    console.error('[Server] Quá thời gian tắt êm, buộc dừng');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
