// Конфигурация приложения. Все значения берутся из переменных окружения (.env).
import crypto from 'node:crypto'

// Локальный запуск без Docker: подхватываем web/backend/.env, если файл есть.
// Уже заданные переменные окружения (например, из docker compose) не перезаписываются.
try {
  process.loadEnvFile('.env')
} catch {
  /* файла .env нет — это нормально */
}

const toInt = (value, fallback) => {
  const n = Number.parseInt(value ?? '', 10)
  return Number.isFinite(n) ? n : fallback
}

const toBool = (value, fallback) => {
  if (value === undefined || value === '') return fallback
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase())
}

// '900' | '15m' | '2h' | '1d' -> секунды
function parseDuration(value) {
  const m = /^(\d+)\s*([smhd]?)$/.exec(String(value).trim())
  if (!m) throw new Error(`ACCESS_TOKEN_TTL: непонятный формат «${value}» (пример: 15m)`)
  return Number(m[1]) * { '': 1, s: 1, m: 60, h: 3600, d: 86400 }[m[2]]
}

// Секрет: в production обязателен (>= 32 символов), в dev/test генерируется случайно.
function resolveSecret(name, value, isProduction, warnings) {
  if (value && value.length >= 32) return value
  if (isProduction) {
    throw new Error(`Переменная ${name} обязательна в production и должна быть не короче 32 символов`)
  }
  warnings.push(
    `${name} не задан (или короче 32 символов) — сгенерирован случайный. ` +
      'Токены перестанут действовать после перезапуска. Задайте значение в .env.',
  )
  return crypto.randomBytes(48).toString('hex')
}

/**
 * Собирает конфиг из process.env. Параметр overrides нужен тестам.
 */
export function loadConfig(overrides = {}) {
  const env = process.env
  const nodeEnv = overrides.nodeEnv ?? env.NODE_ENV ?? 'development'
  const isProduction = nodeEnv === 'production'
  const warnings = []

  const frontendOrigins = (overrides.frontendOrigins ?? env.FRONTEND_ORIGIN ?? (isProduction ? '' : 'http://localhost:5173'))
    .toString()
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean)

  const config = {
    nodeEnv,
    isProduction,
    isTest: nodeEnv === 'test',
    port: toInt(env.PORT, 4000),
    databaseUrl: env.DATABASE_URL,

    // CORS: пустой список = CORS выключен (same-origin через Nginx)
    frontendOrigins,
    // Сколько прокси стоит перед API (нужно для req.ip и X-Forwarded-Proto)
    trustProxy: toInt(env.TRUST_PROXY, 0),
    bodyLimit: env.BODY_LIMIT ?? '100kb',
    // Фото профиля: лимит тела только для PUT /api/auth/me/avatar и размер файла после декодирования
    avatarBodyLimit: env.AVATAR_BODY_LIMIT ?? '1mb',
    avatarMaxBytes: toInt(env.AVATAR_MAX_BYTES, 300 * 1024),
    // Файлы ДЗ (base64 в JSON): лимит тела только для маршрутов загрузки; сам файл — до 10 МБ (services/files.js)
    attachmentBodyLimit: env.ATTACHMENT_BODY_LIMIT ?? '15mb',
    // Видео уроков: каталог на диске и лимит сырого тела PUT /api/teacher/lessons/:id/video
    uploadDir: env.UPLOAD_DIR ?? 'uploads',
    videoBodyLimit: env.VIDEO_BODY_LIMIT ?? '210mb',
    videoMaxBytes: toInt(env.VIDEO_MAX_BYTES, 200 * 1024 * 1024),

    jwt: {
      accessSecret: resolveSecret('JWT_ACCESS_SECRET', env.JWT_ACCESS_SECRET, isProduction, warnings),
      accessTtlSeconds: parseDuration(env.ACCESS_TOKEN_TTL ?? '15m'),
      issuer: 'eduspace',
      audience: 'eduspace-web',
    },

    refresh: {
      // Секрет для HMAC-хэша refresh-токенов в БД
      secret: resolveSecret('REFRESH_TOKEN_SECRET', env.REFRESH_TOKEN_SECRET, isProduction, warnings),
      ttlDays: toInt(env.REFRESH_TTL_DAYS, 1),
      rememberTtlDays: toInt(env.REFRESH_TTL_REMEMBER_DAYS, 30),
      cookieName: 'refresh_token',
      // После ротации старый токен какое-то время считаем «гонкой вкладок», а не кражей
      reuseGraceMs: 10_000,
    },

    cookie: {
      // Secure включаем только при HTTPS. По умолчанию — в production, если явно не отключено.
      secure: toBool(env.COOKIE_SECURE, isProduction),
      sameSite: 'lax',
    },

    // Защита от перебора пароля (ключ ip + email)
    loginLimit: {
      maxAttempts: toInt(env.LOGIN_MAX_ATTEMPTS, 5),
      lockMinutes: toInt(env.LOGIN_LOCK_MINUTES, 15),
    },
    // Сброс пароля: TTL ссылки и лимит запросов (тот же LoginAttempt, ключ pwdreset|…)
    passwordReset: {
      ttlMinutes: toInt(env.PASSWORD_RESET_TTL_MINUTES, 60),
      maxAttempts: toInt(env.PASSWORD_RESET_MAX_ATTEMPTS, 5),
      lockMinutes: toInt(env.PASSWORD_RESET_LOCK_MINUTES, 15),
    },
    // Подтверждение email: TTL ссылки; лимит resend/перебора — тот же resetLimiter
    emailVerification: {
      ttlMinutes: toInt(env.EMAIL_VERIFICATION_TTL_MINUTES, 24 * 60),
    },
    // Общий лимит запросов к /api/auth с одного IP
    authRateLimit: {
      windowMs: toInt(env.AUTH_RATE_WINDOW_MS, 15 * 60 * 1000),
      max: toInt(env.AUTH_RATE_MAX, 200),
    },

    // Общий лимит запросов к /api с одного IP и отдельный — на загрузку файлов
    apiRateLimit: {
      windowMs: toInt(env.API_RATE_WINDOW_MS, 60 * 1000),
      max: toInt(env.API_RATE_MAX, 600),
    },
    uploadRateLimit: {
      windowMs: toInt(env.UPLOAD_RATE_WINDOW_MS, 60 * 1000),
      max: toInt(env.UPLOAD_RATE_MAX, 30),
    },

    seed: (env.SEED ?? 'auto').toLowerCase(),

    // Почта: без SMTP_HOST письма только логируются (dev/test). Не храните пароль SMTP в репозитории.
    // SMTP_SECURE=true для порта 465 (SSL); по умолчанию STARTTLS на 587.
    mail: {
      enabled: Boolean(env.SMTP_HOST),
      from: env.MAIL_FROM ?? 'noreply@eduspace.local',
      host: env.SMTP_HOST || undefined,
      port: toInt(env.SMTP_PORT, 587),
      secure: toBool(env.SMTP_SECURE, toInt(env.SMTP_PORT, 587) === 465),
      user: env.SMTP_USER || undefined,
      pass: env.SMTP_PASS || undefined,
      // Куда уходят обращения с формы «Связаться с нами»
      contactTo: env.CONTACT_EMAIL || undefined,
    },

    warnings,
  }

  return deepMerge(config, overrides.deep ?? {})
}

function deepMerge(target, source) {
  for (const [key, value] of Object.entries(source)) {
    if (value && typeof value === 'object' && !Array.isArray(value) && typeof target[key] === 'object') {
      deepMerge(target[key], value)
    } else {
      target[key] = value
    }
  }
  return target
}
