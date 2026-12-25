# syntax=docker/dockerfile:1

FROM node:22-slim AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

COPY tsconfig.json llms.txt ./
COPY src ./src
COPY scripts ./scripts
COPY assets ./assets
COPY presets ./presets
COPY public ./public

RUN npm run build -- --empty-snapshot

FROM node:22-slim AS runner
WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=5174 \
    ROCHE_DATA_DIR=/data

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

COPY --from=builder /app/dist/index.html ./dist/index.html
COPY scripts ./scripts
COPY src ./src
COPY presets ./presets

RUN mkdir -p /data && chown -R node:node /data /app

USER node
EXPOSE 5174
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5174) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "scripts/server/index.mjs"]
