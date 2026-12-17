// Service worker do "Para Onde Foi Meu Dinheiro".
// Por enquanto só se instala e assume o controle das páginas.
// Na etapa 4 ele passa a receber as notificações push dos lembretes de contas.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
