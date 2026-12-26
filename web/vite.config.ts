import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const rootDir = fileURLToPath(new URL('.', import.meta.url));
// Mặc định trỏ cổng dev 4101 để tránh đụng backend prod đang chạy ở 4001.
const apiTarget = process.env.API_TARGET || 'http://127.0.0.1:4101';

const allowedHosts = [
  'onhand-stock.nport.link',
  '.nport.link',
  'stock.bonstu.site',
  '.bonstu.site',
];

const proxy = {
  '/api': {
    target: apiTarget,
    changeOrigin: true,
  },
};

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': path.resolve(rootDir, '../shared'),
    },
  },
  server: {
    port: 5178,
    strictPort: false,
    host: true,
    allowedHosts,
    proxy,
  },
  preview: {
    port: 5178,
    strictPort: false,
    host: true,
    allowedHosts,
    proxy,
  },
});
