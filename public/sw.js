// Service worker do "Para Onde Foi Meu Dinheiro".
// Deixa o app ser instalado e recebe os lembretes de contas (notificações push).
// Não guarda nenhum dado financeiro: tudo continua só no servidor do app.

const APP_NAME = "Para Onde Foi Meu Dinheiro";
const ICON = "/icons/icon-192.png";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

/** Só endereços do próprio app (começam com uma barra). */
function safePath(url, fallback) {
  return typeof url === "string" && url.startsWith("/") && !url.startsWith("//") ? url : fallback;
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const billId = Number.isInteger(data.billId) ? data.billId : null;
  const options = {
    body: typeof data.body === "string" ? data.body : "",
    tag: typeof data.tag === "string" ? data.tag : "aviso",
    renotify: true,
    icon: ICON,
    lang: "pt-BR",
    data: { url: safePath(data.url, "/contas"), billId },
    // O iPhone não mostra estes botões: lá, tocar no aviso abre a conta com os mesmos botões.
    actions: billId
      ? [
          { action: "pago", title: "Já paguei" },
          { action: "depois", title: "Lembrar mais tarde" },
        ]
      : [],
  };
  event.waitUntil(self.registration.showNotification(typeof data.title === "string" ? data.title : APP_NAME, options));
});

self.addEventListener("notificationclick", (event) => {
  const { url, billId } = event.notification.data || {};
  event.notification.close();
  if (billId && (event.action === "pago" || event.action === "depois")) {
    event.waitUntil(answer(billId, event.action, url));
  } else {
    event.waitUntil(openPage(url || "/contas"));
  }
});

/** "Já paguei" ou "Lembrar mais tarde" direto da notificação, sem abrir o app. */
async function answer(billId, action, url) {
  try {
    const response = await fetch("/api/lembretes/acao", {
      method: "POST",
      credentials: "same-origin",
      redirect: "manual",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ billId, acao: action }),
    });
    const result = response.ok ? await response.json() : null;
    if (result && result.ok) {
      await self.registration.showNotification(result.titulo || APP_NAME, {
        body: result.mensagem || "",
        tag: `conta-${billId}`,
        icon: ICON,
        lang: "pt-BR",
        data: { url: "/contas", billId: null },
      });
      return;
    }
  } catch {
    // Sem internet: cai no plano B abaixo.
  }
  // Sem login ou sem internet: abre a conta para resolver por lá.
  await openPage(safePath(url, `/contas/${billId}?de=lembrete`));
}

/** Traz o app para a frente na página pedida (ou abre uma janela nova). */
async function openPage(path) {
  const target = new URL(path, self.location.origin).href;
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of windows) {
    if (new URL(client.url).origin !== self.location.origin) continue;
    try {
      await client.focus();
      await client.navigate(target);
      return;
    } catch {
      // Janela que não aceita navegar: abre outra.
    }
  }
  await self.clients.openWindow(target);
}
