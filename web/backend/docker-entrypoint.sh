#!/bin/sh
# Точка входа API-контейнера: миграции -> (опционально) сид -> запуск сервера.
set -eu

PRISMA="node node_modules/prisma/build/index.js"

echo "[entrypoint] Применяем миграции Prisma (migrate deploy)…"
attempt=0
until $PRISMA migrate deploy; do
  attempt=$((attempt + 1))
  if [ "$attempt" -ge 15 ]; then
    echo "[entrypoint] Не удалось применить миграции: БД недоступна или миграция содержит ошибку." >&2
    exit 1
  fi
  echo "[entrypoint] Повтор через 2 с ($attempt/15)…"
  sleep 2
done

# SEED=auto (по умолчанию) — только в пустой БД; true — всегда (идемпотентно); false — никогда
case "${SEED:-auto}" in
  true|TRUE|1) echo "[entrypoint] SEED=true — выполняем сид"; node prisma/seed.js ;;
  false|FALSE|0) echo "[entrypoint] SEED=false — сид пропущен" ;;
  *) node prisma/seed.js --if-empty ;;
esac

echo "[entrypoint] Запускаем API…"
exec "$@"
