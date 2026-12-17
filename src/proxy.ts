import { NextResponse, type NextRequest } from "next/server";

// Checagem rápida antes de cada requisição: sem cookie de sessão, vai para o login.
// A checagem de verdade (sessão válida no banco) acontece em requireUser(), em cada página e ação.
const SESSION_COOKIE = "sessao";
// /api/cron confere a própria senha (CRON_SECRET) e o webhook da Pluggy confere a assinatura de
// cada aviso (PLUGGY_WEBHOOK_SECRET): os dois funcionam sem cookie de sessão.
const PUBLIC_PATHS = new Set(["/entrar", "/api/cron", "/api/openfinance/webhook"]);

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PUBLIC_PATHS.has(pathname) || request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.next();
  }
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ erro: "Faça login para continuar." }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/entrar", request.url));
}

export const config = {
  // Arquivos públicos (ícones, manifest, service worker) não passam pelo login.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|manifest.webmanifest|sw.js|icons/).*)"],
};
