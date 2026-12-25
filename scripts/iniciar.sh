#!/bin/sh
# Liga o app no servidor: atualiza o banco, confere as categorias e abre a porta.
set -e

# Sem o disco permanente, tudo o que você lançasse sumiria na próxima atualização.
if [ -n "$RAILWAY_ENVIRONMENT_ID" ] && [ "$RAILWAY_VOLUME_MOUNT_PATH" != "/dados" ]; then
  echo "Falta o disco permanente: no Railway, crie um Volume neste serviço com o caminho /dados." >&2
  exit 1
fi

mkdir -p /dados
npm run db:deploy
npm run db:seed
exec npm start
