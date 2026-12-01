// Единая точка создания клиента Prisma (ORM поверх PostgreSQL).
import { PrismaClient } from '@prisma/client'

export function createPrisma(databaseUrl) {
  return new PrismaClient(databaseUrl ? { datasourceUrl: databaseUrl } : undefined)
}
