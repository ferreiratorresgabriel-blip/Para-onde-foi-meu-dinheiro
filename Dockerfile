# Imagem de produção do app (usada pelo Railway; serve em qualquer servidor com Docker).
FROM node:22-bookworm-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci --include=dev

COPY . .
RUN npm run build

# O banco fica no disco permanente montado em /dados, nunca dentro da imagem.
ENV NODE_ENV=production DATABASE_URL=file:/dados/dinheiro.db
CMD ["sh", "scripts/iniciar.sh"]
