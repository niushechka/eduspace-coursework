# syntax=docker/dockerfile:1
# API-сервер EduSpace (Express + Prisma). Образы: runtime (боевой) и test (прогон автотестов).

FROM node:22-alpine AS base
# Prisma-движку на Alpine нужна libssl (openssl)
RUN apk add --no-cache openssl
WORKDIR /app

# ---- Установка production-зависимостей и генерация Prisma Client
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY prisma ./prisma
# npm не выполняет postinstall-скрипты Prisma — скачиваем движки явно, затем генерируем клиент
RUN node node_modules/@prisma/engines/scripts/postinstall.js \
 && node node_modules/prisma/build/index.js generate

# ---- Боевой образ
FROM base AS runtime
ENV NODE_ENV=production \
    PORT=4000
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY prisma ./prisma
COPY src ./src
COPY docker-entrypoint.sh ./
RUN mkdir -p /app/uploads/lessons \
 && chmod +x docker-entrypoint.sh \
 && chown -R node:node /app
# Запуск не от root
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=45s --retries=5 \
  CMD wget -qO- http://127.0.0.1:4000/api/health >/dev/null || exit 1
ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "src/server.js"]

# ---- Образ для автотестов: docker compose --profile test run --rm api-test
FROM runtime AS test
ENV NODE_ENV=test
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node test ./test
HEALTHCHECK NONE
ENTRYPOINT []
CMD ["npm", "test"]

# ---- Стадия по умолчанию — боевой образ (так собирает Render и обычный docker build); тесты — через --target test / compose profile test
FROM runtime AS production
