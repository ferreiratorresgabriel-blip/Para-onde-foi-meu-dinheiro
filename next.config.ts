import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// Política de segurança de conteúdo: o app só carrega recursos dele mesmo. A única exceção é
// a janela da Pluggy (Open Finance), onde você autoriza o banco: ela abre num iframe próprio.
const contentSecurityPolicy = [
  "default-src 'self'",
  "frame-src 'self' https://connect.pluggy.ai",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ...(isDev
    ? []
    : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
];

// Para abrir o servidor de desenvolvimento pelo celular (IP da rede ou túnel).
// Ex.: HOSTS_DEV_PERMITIDOS="192.168.0.15,meu-tunel.trycloudflare.com"
const devHosts = (process.env.HOSTS_DEV_PERMITIDOS ?? "")
  .split(",")
  .map((host) => host.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  // Não gerar arquivos de instruções para agentes de IA (AGENTS.md) automaticamente.
  agentRules: false,
  // O indicador do modo dev fica em cima da barra de abas no celular.
  devIndicators: false,
  experimental: {
    agentUpgrade: false,
    serverActions: {
      // Extratos de até 5 MB (o arquivo vai junto com o formulário).
      bodySizeLimit: "6mb",
      // Túneis para testar no celular: em desenvolvimento, os formulários também aceitam esses endereços.
      allowedOrigins: isDev ? devHosts : [],
    },
  },
  cacheComponents: true,
  partialPrefetching: true,
  allowedDevOrigins: devHosts,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        // O service worker nunca pode ficar preso em cache.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
};

export default nextConfig;
