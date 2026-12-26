FROM node:22-alpine

WORKDIR /app

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY server/package.json ./server/

RUN corepack enable && corepack prepare pnpm@11.5.1 --activate
RUN pnpm install --prod --frozen-lockfile --filter onhand-stock-server...

COPY shared ./shared
COPY database/init.sql ./database/init.sql
COPY server/src ./server/src
COPY server/legacy-stocktake ./server/legacy-stocktake

RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001

USER nodejs

WORKDIR /app/server
EXPOSE 4001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://localhost:4001/api/health || exit 1

CMD ["node", "src/main.ts"]
