import { defineConfig } from "prisma/config";

// O Prisma 7 não lê o .env sozinho. Usamos o recurso nativo do Node
// (sem depender do pacote dotenv). Se não houver .env, valem as variáveis do sistema.
try {
  process.loadEnvFile();
} catch {
  // sem arquivo .env
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Sem DATABASE_URL, usa o mesmo banco padrão do .env.example.
    url: process.env.DATABASE_URL || "file:./dev.db",
  },
});
