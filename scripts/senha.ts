// Define ou troca a senha do app pelo terminal: npm run senha
// Útil se você esquecer a senha. Encerra todas as sessões abertas.
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, hashPassword } from "../src/lib/auth/senha";
import { createPrismaClient } from "../src/lib/prisma";

try {
  process.loadEnvFile();
} catch {
  // sem .env: usa as variáveis do sistema
}

/** Pergunta sem mostrar o que é digitado. */
function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    let muted = false;
    const output = new Writable({
      write(chunk, encoding, callback) {
        if (!muted) process.stdout.write(chunk, encoding);
        callback();
      },
    });
    const rl = createInterface({ input: process.stdin, output, terminal: true });
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
    muted = true;
  });
}

async function readFromPipe(): Promise<string> {
  let data = "";
  for await (const chunk of process.stdin) data += chunk;
  return data.split(/\r?\n/)[0] ?? "";
}

async function main() {
  let password: string;
  if (process.stdin.isTTY) {
    password = await askHidden("Nova senha: ");
    const confirmation = await askHidden("Repita a nova senha: ");
    if (password !== confirmation) throw new Error("As duas senhas não são iguais.");
  } else {
    password = await readFromPipe();
  }

  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw new Error(`A senha precisa ter entre ${MIN_PASSWORD_LENGTH} e ${MAX_PASSWORD_LENGTH} caracteres.`);
  }

  const db = createPrismaClient();
  try {
    const passwordHash = await hashPassword(password);
    const existing = await db.user.findFirst();
    if (existing) {
      await db.user.update({ where: { id: existing.id }, data: { passwordHash, failedLogins: 0, lockedUntil: null } });
    } else {
      await db.user.create({ data: { passwordHash } });
    }
    await db.session.deleteMany();
    console.log("Senha definida. Sessões abertas foram encerradas: entre de novo com a nova senha.");
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Não foi possível definir a senha.");
  process.exit(1);
});
