# EduSpace

LMS для курсовой работы по СТСР: каталог курсов, обучение (уроки / ДЗ / тесты), кабинеты студента, преподавателя и администратора. Клиент — SPA на React; сервер — Express + Prisma поверх PostgreSQL; в Docker единая точка входа — Nginx.

## Архитектура

Три контейнера (prod Compose). Браузер ходит только на `web`; API не публикуется наружу, кроме режима разработки.

```mermaid
flowchart LR
  Browser["Browser"]
  Web["web\nNginx + React build\n:8080"]
  Vite["Vite HMR\n:5173\n(dev)"]
  Api["api\nExpress + Prisma\n:4000"]
  Db["db\nPostgreSQL 16"]

  Browser --> Web
  Browser -.-> Vite
  Web -->|"/api → proxy"| Api
  Vite -->|"proxy /api"| Api
  Api --> Db
```

**Границы:**

| Слой | Ответственность |
|------|-----------------|
| `web` / Vite | UI, маршрутизация по ролям, вызовы `/api` |
| `api` | Auth (JWT access + refresh cookie), бизнес-логика, файлы/видео |
| `db` | Персистентность; схема — `web/backend/prisma/schema.prisma` |

Роли: `student` · `teacher` (нужно одобрение админа) · `admin`.

## Стек

| Область | Технологии |
|---------|------------|
| Frontend | React 19, React Router 7, Vite 8, ESLint |
| Backend | Node.js ≥ 22.13, Express 5, Prisma 6 |
| БД | PostgreSQL 16 |
| Инфра | Docker Compose, Nginx 1.27 (статика + reverse proxy `/api`) |

## Структура репозитория

```
ann/
├── docker-compose.yml          # web + api + db (+ profile test)
├── docker-compose.dev.yml      # публикация api на 127.0.0.1:4000
├── docker-compose.https.yml    # HTTPS-надстройка
├── .env.example                # переменные для Compose
├── docs/                       # материалы КП / диаграммы
├── scripts/gen-certs.sh        # self-signed для HTTPS-профиля
└── web/
    ├── frontend/               # SPA (src/pages/{student,teacher,admin})
    └── backend/                # API (src/routes, prisma/, test/)
```

## Требования

- Docker + Docker Compose v2
- для локальной разработки фронта: Node.js ≥ 22.13, npm
- (опционально) openssl — генерация секретов и TLS-сертификатов

## Быстрый старт (Docker)

```bash
cp .env.example .env
# заполните POSTGRES_PASSWORD, JWT_ACCESS_SECRET, REFRESH_TOKEN_SECRET
# секреты: openssl rand -hex 32

docker compose up --build -d
```

Приложение: **http://localhost:8080** (порт задаётся `WEB_PORT`).

При старте API: `prisma migrate deploy`, затем сид по `SEED` (`auto` — только в пустую БД). Демо-пользователи и демо-курсы — при `SEED_DEMO=true` (см. `.env.example`).

### Разработка с Vite (:5173)

Нужен API на хосте `:4000` (прокси Vite → `127.0.0.1:4000`):

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build -d
cd web/frontend && npm ci && npm run dev
```

В `.env` укажите CORS-origin’ы Vite, например:

`FRONTEND_ORIGIN=http://localhost:8080,http://localhost:5173`

### Переменные окружения

Источник правды — корневой [`.env.example`](.env.example). Не коммитьте `.env`. Ключевые группы:

- **Postgres:** `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` (в Compose `DATABASE_URL` собирается сам)
- **Auth:** `JWT_ACCESS_SECRET`, `REFRESH_TOKEN_SECRET`, TTL access/refresh
- **Edge:** `COOKIE_SECURE`, `TRUST_PROXY`, `FRONTEND_ORIGIN`, `WEB_PORT`
- **Сид:** `SEED`, `SEED_DEMO`
- **Загрузки:** том `lesson_videos` → `UPLOAD_DIR=/app/uploads` в контейнере API

Для API без Docker — [`web/backend/.env.example`](web/backend/.env.example) (`PORT=4000`, свой `DATABASE_URL`).

### HTTPS (опционально)

```bash
./scripts/gen-certs.sh
# COOKIE_SECURE=true, FRONTEND_ORIGIN=https://localhost:8443
docker compose -f docker-compose.yml -f docker-compose.https.yml up --build -d
```

## Основные возможности

| Домен | Содержание |
|-------|------------|
| Каталог | Категории, курсы, карточки преподавателей; запись на курс (заявка → одобрение) |
| Обучение | Модули, уроки (в т.ч. видео), прогресс |
| Контроль | Тесты (попытки, прокторинг-нарушения), домашние задания и сдачи |
| Преподаватель | Конструктор курса, проверка работ, журнал, студенты/заявки |
| Админ | Пользователи и статусы, категории, модерация/блокировка курсов |
| Прочее | Уведомления, сертификаты (кабинет + публичная проверка номера) |

## API (обзор)

Базовый префикс: `/api`. Health: `GET /api/health`.

| Префикс / зона | Назначение | Доступ |
|----------------|------------|--------|
| `/api/auth` | register, login, refresh, logout, `/me`, пароль, аватар | публичные + Bearer |
| `/api/teacher/*` | курсы, модули, уроки/видео, тесты/вопросы, студенты, gradebook, submissions | `teacher` + approved |
| `/api/admin/*` | users, categories, courses, unblock-requests | `admin` |
| `/api/student/*`, enrollments, lessons, tests, attempts, homeworks, certificates | обучение студента | в основном `student` |
| `/api/courses`, `/categories`, `/teachers` | публичный каталог | без роли / optional auth |
| `/api/notifications`, `/api/attachments`, `/api/homeworks/.../attachments` | уведомления и файлы | по роли и владению |
| `/api/events` | SSE (Server-Sent Events): live-уведомления, блокировки, обновления кабинета | Bearer, длинное соединение |

Access — Bearer JWT; refresh — httpOnly cookie на path `/api/auth`. Блокировка аккаунта и смена роли проверяются на каждом запросе к защищённым маршрутам.

**Realtime:** клиент держит `GET /api/events` (fetch + stream, не EventSource — нужен заголовок Authorization). Порты те же (`:8080` / `:4000`), отдельных env не требуется. Nginx для `/api/events` отключает буферизацию (`proxy_buffering off`).

## Разработка

### Frontend (`web/frontend`)

```bash
npm ci
npm run dev      # http://localhost:5173, proxy /api → :4000
npm run lint
npm run build
npm run preview
```

### Backend (`web/backend`)

```bash
npm ci
npm run generate
npm run migrate:dev   # локальные миграции
npm run dev           # watch на :4000
npm test              # нужен тестовый Postgres (см. ниже)
```

Тесты:

```bash
# БД для тестов на 127.0.0.1:55432
docker compose --profile test up -d db-test
cd web/backend && npm test

# или целиком в Compose
docker compose --profile test run --rm api-test
```

## Эксплуатация

1. **Vite + Docker API.** После смены кода API пересобирайте с обоими файлами, иначе порт `:4000` может пропасть:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build -d
   ```
2. **Видео уроков.** Том `lesson_videos` монтируется в `/app/uploads`; без тома загрузки не переживают пересоздание контейнера.
3. **Postgres с хоста.** Порт БД по умолчанию закрыт; для `psql` / Prisma Studio раскомментируйте `ports` у `db` в `docker-compose.yml` (только loopback).
4. **Остановка.** `docker compose down`; сброс данных: `docker compose down -v`.

## Роли и доступ

| Роль | UI | Типичные права |
|------|-----|----------------|
| **student** | `/dashboard`, обучение, ДЗ/тесты, сертификаты | запись на курс, прогресс, сдачи, попытки |
| **teacher** | `/teacher/*` | CRUD своих курсов и программы, проверка, журнал; аккаунт должен быть одобрен админом |
| **admin** | `/admin/*` | пользователи/роли/статусы, категории, модерация курсов |

Публично без входа: лендинг, каталог, страница преподавателей, проверка сертификата (`/certificates`).
