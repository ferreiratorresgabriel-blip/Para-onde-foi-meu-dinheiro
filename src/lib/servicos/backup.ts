import "server-only";
// Backup: uma cópia inteira do banco, tirada com o app ligado, num arquivo só.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PrismaClient } from "@/generated/prisma/client";
import { createPrismaClient } from "@/lib/prisma";

/**
 * Copia o banco e tira da cópia o que dá acesso ao app: a senha (hash), os logins abertos e as
 * chaves de notificação dos aparelhos. Quem restaurar o arquivo cria uma senha nova.
 */
export async function createBackup(source: PrismaClient): Promise<Buffer> {
  const folder = await mkdtemp(join(tmpdir(), "backup-"));
  const file = join(folder, "copia.db");
  try {
    // VACUUM INTO tira uma foto consistente, mesmo que algo seja lançado ao mesmo tempo.
    await source.$executeRaw`VACUUM INTO ${file}`;
    const copy = createPrismaClient(`file:${file}`);
    try {
      await copy.session.deleteMany();
      await copy.user.deleteMany();
      await copy.pushSubscription.deleteMany();
      // Apagar só marca o espaço como livre; o VACUUM tira os dados do arquivo de verdade.
      await copy.$executeRaw`VACUUM`;
    } finally {
      await copy.$disconnect();
    }
    return await readFile(file);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
