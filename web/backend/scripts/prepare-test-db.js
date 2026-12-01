// Подготовка тестовой БД: проверка TEST_DATABASE_URL и применение миграций (prisma migrate deploy).
// Тестовая БД поднимается так:  docker compose --profile test up -d db-test   (из корня проекта)
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { DEFAULT_TEST_DB_URL } from './test-db-url.js'

const url = process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DB_URL

// Тесты очищают таблицы — защита от запуска на рабочей базе
const dbName = new URL(url).pathname.replace('/', '')
if (!dbName.includes('test')) {
  console.error(`Тесты стирают данные. Имя БД «${dbName}» не содержит «test» — отказ.`)
  process.exit(1)
}

const require = createRequire(import.meta.url)
const prismaCli = require.resolve('prisma/build/index.js')
const result = spawnSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
  env: { ...process.env, DATABASE_URL: url },
  encoding: 'utf8',
})
if (result.status !== 0) {
  console.error(result.stdout)
  console.error(result.stderr)
  console.error(
    '\nНе удалось применить миграции к тестовой БД. Запустите её командой из корня проекта:\n' +
      '  docker compose --profile test up -d db-test\n' +
      'или задайте TEST_DATABASE_URL.',
  )
  process.exit(1)
}
console.log(`Тестовая БД готова: ${dbName}`)
