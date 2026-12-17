import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { createPrismaClient } from "./prisma";

// Uma única conexão por processo (no modo dev o Next recarrega módulos; guardamos no globalThis).
const globalForDb = globalThis as unknown as { db?: PrismaClient };

export const db: PrismaClient = globalForDb.db ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForDb.db = db;
}
