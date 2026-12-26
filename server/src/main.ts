import { config as loadDotenv } from 'dotenv';
import { createApp } from './app.ts';
import { createCatalogService } from './catalog/service.ts';
import { parseEnv } from './env.ts';
import { createOdooClient } from './odoo/client.ts';
import { ArteService } from './suppliers/arte/service.ts';
import { GimmerstaService } from './suppliers/gimmersta/service.ts';

loadDotenv();

const env = parseEnv(process.env);
const odoo = createOdooClient(env.odoo);
const catalogService = createCatalogService({
  odoo,
  monitorVariantIds: env.monitorVariantIds,
});
const arteService = new ArteService(env.arte);
const gimmerstaService = new GimmerstaService(env.gimmersta);

const app = await createApp({
  catalogService,
  arteService,
  gimmerstaService,
  databaseUrl: env.databaseUrl,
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
  server.close(err => {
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
