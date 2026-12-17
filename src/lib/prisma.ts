import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";

/** Banco padrão, o mesmo do .env.example. */
export const DEFAULT_DATABASE_URL = "file:./dev.db";

/** Cria o cliente do banco. Usado pelo app (via db.ts) e pelos scripts (seed, senha). */
export function createPrismaClient(url: string = process.env.DATABASE_URL || DEFAULT_DATABASE_URL): PrismaClient {
  return new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
}
