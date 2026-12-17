// npm run chaves — gera as chaves que o app mesmo pode criar e grava no .env:
//   - VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY: notificações push dos lembretes de contas;
//   - CRON_SECRET: senha da rota /api/cron (para um agendador externo, se você usar).
// Só preenche o que está faltando (nunca troca uma chave que já existe) e nunca
// mostra os valores na tela: só os nomes do que foi adicionado.
// Chaves de serviços de fora (Anthropic, Pluggy) você cria na conta de cada serviço.
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { generateVAPIDKeys } from "web-push";

const ENV_FILE = ".env";
const EXAMPLE_FILE = ".env.example";

/** Valor atual de uma variável no texto do .env ("" se não existe ou está vazia). */
function currentValue(text: string, name: string): string {
  const line = text.split(/\r?\n/).find((row) => row.trim().startsWith(`${name}=`));
  if (!line) return "";
  return line
    .slice(line.indexOf("=") + 1)
    .trim()
    .replace(/^["']|["']$/g, "");
}

/** Troca a linha vazia (NOME="") pelo valor, ou acrescenta no fim. */
function setValue(text: string, name: string, value: string): string {
  const pattern = new RegExp(`^${name}=.*$`, "m");
  if (pattern.test(text)) return text.replace(pattern, `${name}="${value}"`);
  return `${text.replace(/\s*$/, "")}\n${name}="${value}"\n`;
}

function main() {
  if (!existsSync(ENV_FILE)) {
    if (!existsSync(EXAMPLE_FILE)) throw new Error("Não achei o .env nem o .env.example. Rode na pasta do projeto.");
    copyFileSync(EXAMPLE_FILE, ENV_FILE);
    console.log("Criei o .env a partir do .env.example.");
  }
  let text = readFileSync(ENV_FILE, "utf8");
  const added: string[] = [];

  if (!currentValue(text, "VAPID_PUBLIC_KEY") || !currentValue(text, "VAPID_PRIVATE_KEY")) {
    // As duas andam juntas: se faltar uma, gera o par de novo.
    const keys = generateVAPIDKeys();
    text = setValue(text, "VAPID_PUBLIC_KEY", keys.publicKey);
    text = setValue(text, "VAPID_PRIVATE_KEY", keys.privateKey);
    added.push("VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY");
  }
  if (!currentValue(text, "CRON_SECRET")) {
    text = setValue(text, "CRON_SECRET", randomBytes(32).toString("base64url"));
    added.push("CRON_SECRET");
  }

  if (added.length === 0) {
    console.log("Nada a fazer: o .env já tem VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e CRON_SECRET.");
    return;
  }
  writeFileSync(ENV_FILE, text, { mode: 0o600 });
  console.log(`Adicionei ao .env: ${added.join(", ")}.`);
  console.log("Reinicie o app (npm run dev) para as chaves valerem.");
  if (added.includes("VAPID_PUBLIC_KEY")) {
    console.log("Os celulares que já tinham ativado os lembretes precisam ativar de novo (Configurações > Lembretes).");
  }
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Não consegui gerar as chaves.");
  process.exit(1);
}
