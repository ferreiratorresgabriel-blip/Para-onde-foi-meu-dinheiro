import { createHash, randomBytes } from "node:crypto";

/** Token aleatório de 256 bits que vai no cookie. */
export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

/** No banco guardamos só o hash do token: quem ler o banco não consegue entrar. */
export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
