import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { createPrismaClient } from "@/lib/prisma";
import { createBackup } from "./backup";

const folder = mkdtempSync(join(tmpdir(), "teste-backup-"));
let db: PrismaClient;

beforeAll(async () => {
  const url = `file:${join(folder, "original.db")}`;
  execFileSync("npx", ["prisma", "migrate", "deploy"], { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  db = createPrismaClient(url);
  await db.user.create({
    data: { passwordHash: "HASH-SECRETO", sessions: { create: { id: "SESSAO-SECRETA", expiresAt: new Date() } } },
  });
  await db.pushSubscription.create({ data: { endpoint: "https://exemplo/APARELHO-SECRETO", p256dh: "x", auth: "y" } });
  await db.account.create({
    data: {
      name: "Dinheiro",
      bank: "Dinheiro",
      type: "CASH",
      initialBalanceDate: "2026-12-01",
      transactions: { create: { date: "2026-12-25", amountCents: -5230, description: "Mercado", paymentMethod: "PIX", source: "MANUAL" } },
    },
  });
}, 30_000);

afterAll(async () => {
  await db.$disconnect();
  rmSync(folder, { recursive: true, force: true });
});

it("leva os lançamentos e deixa de fora senha, logins e aparelhos", async () => {
  const backup = await createBackup(db);
  for (const secret of ["HASH-SECRETO", "SESSAO-SECRETA", "APARELHO-SECRETO"]) {
    expect(backup.includes(secret), secret).toBe(false);
  }

  const file = join(folder, "restaurado.db");
  writeFileSync(file, backup);
  const restored = createPrismaClient(`file:${file}`);
  expect(await restored.transaction.findMany({ select: { description: true, amountCents: true } })).toEqual([
    { description: "Mercado", amountCents: -5230 },
  ]);
  await restored.$disconnect();

  // O banco em uso continua intacto.
  expect(await db.user.count()).toBe(1);
  expect(await db.session.count()).toBe(1);
  expect(await db.pushSubscription.count()).toBe(1);
});
