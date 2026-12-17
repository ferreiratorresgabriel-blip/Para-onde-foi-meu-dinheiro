// npm run db:seed — cria só o necessário para o app funcionar (categorias e configurações).
// Para preencher com dados fictícios de exemplo, use: npm run db:exemplo
import { createPrismaClient } from "../src/lib/prisma";
import { ensureBaseData } from "./dados-base";

try {
  process.loadEnvFile();
} catch {
  // sem .env
}

async function main() {
  const db = createPrismaClient();
  try {
    await ensureBaseData(db);
    console.log("Categorias e configurações prontas.");
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
