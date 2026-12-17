import type { MetadataRoute } from "next";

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
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
