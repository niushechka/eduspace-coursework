// Точка входа: подключение к PostgreSQL, запуск HTTP-сервера, корректное завершение.
import { createApp } from './app.js'
import { loadConfig } from './config.js'
import { createPrisma } from './db/prisma.js'

const config = loadConfig()
config.warnings.forEach((w) => console.warn(`[config] ВНИМАНИЕ: ${w}`))

if (!config.databaseUrl) {
  console.error('[config] Не задан DATABASE_URL (строка подключения к PostgreSQL)')
  process.exit(1)
}

const prisma = createPrisma(config.databaseUrl)
const app = createApp({ prisma, config })

const server = app.listen(config.port, () => {
  console.log(`EduSpace API слушает порт ${config.port} (${config.nodeEnv})`)
})

// Раз в час чистим просроченные refresh-токены и старые счётчики входа
const cleanup = setInterval(() => app.locals.maintenance().catch((e) => console.error('[cleanup]', e.message)), 3_600_000)
cleanup.unref()

async function shutdown(signal) {
  console.log(`Получен ${signal}, останавливаемся…`)
  clearInterval(cleanup)
  server.close(async () => {
    await prisma.$disconnect()
    process.exit(0)
  })
  setTimeout(() => process.exit(1), 10_000).unref()
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
