import type { MetadataRoute } from "next";

const SHORTCUT_ICON = { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" };

/** Manifesto do PWA: permite instalar o app na tela inicial do celular. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Para Onde Foi Meu Dinheiro",
    short_name: "Meu Dinheiro",
    description: "Veja todo o dinheiro que entra e sai, para onde ele vai e quais contas vencem.",
    lang: "pt-BR",
    start_url: "/inicio",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    // Segure o ícone do app no Android para ver os atalhos; arraste um deles para a tela inicial.
    shortcuts: [
      { name: "Saiu dinheiro", short_name: "Saiu", url: "/novo?tipo=gasto", icons: [SHORTCUT_ICON] },
      { name: "Entrou dinheiro", short_name: "Entrou", url: "/novo?tipo=ganho", icons: [SHORTCUT_ICON] },
      { name: "Para onde foi no mês", short_name: "Meu mês", url: "/gastos", icons: [SHORTCUT_ICON] },
    ],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
