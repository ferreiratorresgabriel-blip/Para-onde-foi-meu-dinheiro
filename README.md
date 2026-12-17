# Para Onde Foi Meu Dinheiro

App web de finanças pessoais, em português do Brasil, feito primeiro para o celular e instalável na tela inicial (PWA). Mostra todo o dinheiro que entra e sai, para onde ele vai, por que não sobra no fim do mês e quais contas estão vencendo.

É um app para **uma única pessoa**: não há cadastro de usuários, só uma senha.

## Requisitos

- Node.js 22 ou mais novo
- npm 10 ou mais novo

## Instalar e rodar

```bash
npm install                 # instala as dependências e gera o cliente do banco
cp .env.example .env        # cria o arquivo de configuração local
npm run db:deploy           # cria o banco SQLite (dev.db) com todas as tabelas
npm run db:seed             # cria as categorias e as configurações padrão
npm run db:exemplo          # opcional: preenche com dados FICTÍCIOS para explorar
npm run dev                 # abre em http://localhost:3000
```

No primeiro acesso o app pede para você **criar a senha**. Depois é só entrar com ela.

Esqueceu a senha? Rode `npm run senha` no terminal, na pasta do projeto. Isso define uma senha nova e encerra todas as sessões abertas.

> `npm run db:exemplo` nunca apaga dados seus: se encontrar qualquer transação importada ou lançada por você, ele para sem mexer em nada.

## Testar no celular

**Só para ver as telas** (mesma rede Wi-Fi):

1. Descubra o IP do computador na rede (o `npm run dev` mostra em "Network", por exemplo `http://192.168.0.15:3000`).
2. No `.env`, coloque esse IP em `HOSTS_DEV_PERMITIDOS="192.168.0.15"` e reinicie o `npm run dev`.
3. Abra o endereço no navegador do celular.

**Para instalar como app e, depois, receber notificações**, o celular exige HTTPS. O jeito mais simples é um túnel:

1. Instale o [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) e rode `cloudflared tunnel --url http://localhost:3000`.
2. Ele mostra um endereço `https://algo.trycloudflare.com`. Coloque o domínio em `HOSTS_DEV_PERMITIDOS` e reinicie o `npm run dev`.
3. Abra o endereço no celular e instale:
   - **iPhone (Safari):** Compartilhar → Adicionar à Tela de Início. O iPhone só recebe notificações de apps adicionados à tela inicial.
   - **Android (Chrome):** menu ⋮ → Instalar app.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Roda o app em modo de desenvolvimento |
| `npm run build` / `npm start` | Gera e roda a versão de produção |
| `npm run lint` | Confere o código com o ESLint |
| `npm test` | Roda os testes (Vitest) |
| `npm run typecheck` | Confere os tipos do TypeScript |
| `npm run db:deploy` | Aplica as migrações no banco |
| `npm run db:migrate` | Cria uma migração nova depois de mudar `prisma/schema.prisma` |
| `npm run db:seed` | Cria categorias e configurações (pode rodar várias vezes) |
| `npm run db:exemplo` | Preenche com dados fictícios de exemplo |
| `npm run db:reset` | Apaga o banco e recria do zero (cuidado: apaga tudo) |
| `npm run senha` | Define ou troca a senha do app |

## Variáveis do `.env`

| Variável | Obrigatória | Para que serve |
| --- | --- | --- |
| `DATABASE_URL` | não | Caminho do banco SQLite. Sem ela, o app usa `file:./dev.db` |
| `HOSTS_DEV_PERMITIDOS` | não | IPs ou domínios extras que podem abrir o servidor de desenvolvimento (celular na rede, túnel HTTPS), separados por vírgula |

As próximas etapas vão acrescentar as chaves das notificações push (VAPID), o segredo do job de lembretes (`CRON_SECRET`) e as credenciais do Open Finance. Todas ficam só no `.env`, que nunca vai para o git.

## Como o app está organizado

```
prisma/
  schema.prisma       tabelas do banco
  migrations/         histórico de mudanças do banco
  dados-base.ts       categorias padrão
  seed.ts             npm run db:seed
  exemplo-dados.ts    gerador dos dados fictícios (testado)
  exemplo.ts          npm run db:exemplo
public/
  sw.js               service worker (PWA e, na etapa 4, notificações)
  icons/              ícones do app
scripts/senha.ts      npm run senha
src/
  app/
    entrar/           login e criação da senha
    (app)/            telas logadas: inicio, gastos, ganhos, contas, configuracoes, novo
    manifest.ts       manifesto do PWA
    globals.css       cores do app (tokens)
  components/         anel, barra de abas, selos, ícones
  lib/
    auth/             senha (Argon2id), sessão, bloqueio de tentativas
    calculos/         regras de soma do mês (com testes)
    contas/           status das contas a pagar (com testes)
    cores.ts          significado de cada cor
    datas.ts          datas no horário de Brasília (com testes)
    dinheiro.ts       valores em R$ (com testes)
  proxy.ts            manda para o login quem não está logado
```

Convenções do código:

- Dinheiro sempre em **centavos** (número inteiro), para não ter erro de arredondamento.
- Datas de transações e vencimentos guardadas como texto `AAAA-MM-DD`, no horário de Brasília.
- Transferências entre as suas próprias contas (inclusive o pagamento da fatura do cartão) **não contam** como ganho nem como gasto.

## Cores com significado fixo

| Cor | Significado |
| --- | --- |
| Verde, amarelo, vermelho | Semáforo dos **gastos**, comparado com a sua própria média |
| Cinza | Ainda aprendendo o seu padrão (primeiro mês) |
| Azul | Ganhos e entradas (e conta paga) |
| Laranja / roxo | Conta vence hoje / conta atrasada |
| Grafite | Cor de destaque da interface (botões, anel) |

A paleta padrão do Tailwind está desligada de propósito: só existem as cores acima (veja `src/app/globals.css`). Cor nunca aparece sozinha: sempre vem com ícone e texto.

## Segurança

- Senha guardada só como hash **Argon2id**. O banco guarda só o hash do token de sessão.
- Sessão em cookie `httpOnly`, `SameSite=Lax` e `Secure` em produção (exige HTTPS).
- Bloqueio progressivo após 5 senhas erradas seguidas (de 1 até 15 minutos).
- Todas as telas e ações conferem a sessão no servidor; o `proxy.ts` só faz o primeiro filtro.
- Entradas validadas com zod. Nada de senha ou dado financeiro nos logs.
- Cabeçalhos de segurança (CSP, `X-Frame-Options`, `nosniff`) configurados em `next.config.ts`.

## Produção

```bash
npm run build
npm start
```

- Precisa de HTTPS (o cookie de sessão é `Secure` em produção).
- O SQLite é um arquivo: use um servidor com disco permanente (VPS, ou Railway/Fly com volume). Plataformas sem disco permanente, como a Vercel, não servem.
- Backup = copiar o arquivo do banco (`dev.db` ou o que estiver em `DATABASE_URL`).

## Etapas do projeto

1. ✅ Projeto base: estrutura, banco, login, layout com 4 abas, sistema de cores, PWA e dados de exemplo
2. Importação OFX/CSV, categorização automática com aprendizado e lançamento manual
3. Telas Início, Gastos e Ganhos com os cálculos (limite diário, previsão, ranking, semáforo)
4. Contas a pagar, notificações push, arquivo .ics e job de lembretes
5. Relatório mensal
6. Open Finance com Pluggy

## Notas para quem for mexer no código

Este projeto usa **Next.js 16** com Cache Components ligado: as páginas logadas leem os dados dentro de um `<Suspense>`. O que mudou em relação a versões antigas está documentado em `node_modules/next/dist/docs/`. Exemplos: `middleware.ts` virou `proxy.ts`, e `next lint` foi removido, por isso o projeto usa `eslint` direto.
