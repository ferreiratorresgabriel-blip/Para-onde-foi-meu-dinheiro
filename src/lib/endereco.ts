import "server-only";
import { headers } from "next/headers";

const HOST_PATTERN = /^[a-z0-9.-]+(:\d{1,5})?$/i;

/** Endereço do app do jeito que o celular abriu (para o link da conta dentro do evento da agenda). */
export async function requestOrigin(): Promise<string | undefined> {
  const list = await headers();
  const host = list.get("x-forwarded-host")?.split(",")[0].trim() || list.get("host") || "";
  if (!HOST_PATTERN.test(host)) return undefined;
  const forwarded = list.get("x-forwarded-proto")?.split(",")[0].trim();
  const local = host.startsWith("localhost") || host.startsWith("127.0.0.1");
  const protocol = forwarded === "http" || forwarded === "https" ? forwarded : local ? "http" : "https";
  return `${protocol}://${host}`;
}
