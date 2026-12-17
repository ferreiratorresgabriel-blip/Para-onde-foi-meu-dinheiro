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

## Como usar

### Importar o extrato do banco ou a fatura do cartão

1. No app ou no site do seu banco, procure **Exportar extrato** e escolha o formato **OFX** (às vezes aparece como "Money" ou "Quicken") ou **CSV**. Para o cartão, exporte a fatura em CSV ou OFX.
2. No app: **Configurações → Importar extrato** (ou **Bancos e cartões → Importar extrato**) e escolha o arquivo.
3. Confira a prévia: de qual conta é o arquivo, quantas movimentações são novas, quais são transferências e quais ficaram sem categoria. Toque em **Importar**.

O que o app faz sozinho:

- **Descobre o formato** (OFX ou CSV, separador, formato de data e de valor, acentos) e, na segunda vez, **reconhece a conta** pelo arquivo.
- **Não duplica nada:** importar o mesmo arquivo duas vezes, ou dois extratos com dias em comum, só traz o que ainda não estava no app. Movimentações só "parecidas" (mesmo valor e dia, descrição diferente) ficam desmarcadas para você decidir.
- **Fatura do cartão:** se o arquivo mostra as compras como valores positivos, o app inverte os sinais (e avisa). Parcelas ("Parcela 2/6") e estornos são reconhecidos.
- **Transferências entre as suas contas** não contam como gasto nem como ganho. O app reconhece pagamento de fatura, aplicação e resgate, e liga as duas pontas quando as duas contas estão no app: a saída no banco com o pagamento recebido no cartão, ou um Pix seu para você mesmo (mesmo valor e mesmo nome nos dois lados).
- **Categoriza** pelo histórico das suas correções e por palavras-chave. O que não reconhecer vai para **Sem categoria**.

Limite de 5 MB por arquivo. Importou o arquivo errado? Em **Bancos e cartões → a conta → Arquivos importados → Desfazer importação**.

**Arquivos de exemplo:** rodando com `npm run dev`, a tela de importar mostra dois links para baixar um extrato OFX e uma fatura CSV fictícios (do "Banco Gama"), bons para testar no celular. Esses links não aparecem na versão de produção.

### Lançar um gasto em dinheiro

Toque no **+**, digite o valor e toque na categoria: pronto, já salvou. Data (hoje, ontem ou outra) e descrição são opcionais. Lançou errado? Toque em **Desfazer** no aviso que aparece embaixo.

O **+** é só para dinheiro vivo. Compras no cartão, Pix e débito chegam pelo extrato.

**Saque e dinheiro não contam duas vezes.** O saque aparece em "Saques" até você lançar o que gastou com aquele dinheiro. Cada gasto em dinheiro "consome" o saque mais antigo dos últimos 60 dias: se você sacou R$ 200 e lançou R$ 50 de feira, ficam R$ 150 em "Saques" e R$ 50 em "Mercado". Por isso um gasto lançado hoje pode diminuir os "Saques" do mês passado.

### Organizar o que ficou sem categoria

Em **Configurações → Organizar** (ou pelo aviso na aba Gastos e pelo botão que aparece depois de importar), cada movimentação sem categoria mostra sugestões. Um toque resolve e o app:

- aplica a mesma categoria às outras movimentações iguais que ele tinha categorizado sozinho (as que você escolheu à mão não mudam);
- cria uma **regra**, e as próximas iguais já chegam categorizadas.

Para trocar a categoria de qualquer movimentação, abra a movimentação (pela categoria, em Gastos ou Ganhos, ou pela conta, em Bancos e cartões) e escolha outra. As regras ficam em **Configurações → Regras aprendidas**, onde dá para esquecer uma regra. Uma regra de uma palavra só vale quando a descrição **começa** com ela: a regra "eletrônica" pega "ELETRÔNICA CENTRO", mas não "LOJA ELETRÔNICA".

### Conferir o saldo com o banco

Em **Bancos e cartões → a conta**, digite o saldo que o app do banco mostra hoje. O app confere a conta **saldo inicial + entradas − saídas = saldo atual** e avisa se não bater, mostrando a diferença e o que pode ter causado (um período que faltou importar, algo repetido ou o saldo inicial diferente). Arquivos OFX costumam trazer o saldo, e aí a conferência é automática.

### Entender o seu mês

- **Início**: o anel mostra quanto **sobrou** (ou faltou) no mês até agora, na cor do semáforo. Embaixo dele, o que entrou (azul) e o que saiu, quanto você **pode gastar hoje**, como o mês fecha **no ritmo atual** e o **maior vilão do mês**. Se houver conta atrasada ou vencendo hoje, um aviso aparece no topo.
- **Gastos**: a frase do topo diz onde foi a maior parte do dinheiro. A rosca mostra cada categoria; toque numa fatia para ver o valor e abrir as movimentações (da maior para a menor). Na lista, cada categoria tem valor, % do total, a comparação com o mês anterior e a cor do semáforo com uma frase curta. Em **Forma de pagamento** aparecem Pix, crédito, débito, boleto, saque etc. Mais abaixo ficam as **assinaturas** (quanto custam por mês e por ano) e os **gastinhos** que se repetem.
- **Ganhos**: quanto entrou no mês, de onde veio (salário, Pix recebido, rendimentos...) e as colunas dos últimos 6 meses, sempre em azul.
- Use os botões **‹ mês** e **mês ›** para ver meses anteriores.
- O semáforo pode ser ajustado em **Configurações → O que cada cor quer dizer → Ajustar quando muda de cor**.

## Como o app calcula

- **Semáforo**: o gasto é comparado com a **sua média** dos últimos 3 meses completos (ou os que existirem), sempre **até o mesmo dia do mês**: no dia 10, o que você gastou até o dia 10 contra o que costuma gastar até o dia 10. Abaixo de 90% da média é verde, entre 90% e 110% é amarelo, acima de 110% é vermelho (os limites são ajustáveis). No primeiro mês tudo fica cinza: "Ainda estou aprendendo seu padrão". Vale para o anel, o total, cada categoria e o limite do dia. "Sem categoria" fica de fora da comparação.
- **Hoje você pode gastar** = dinheiro livre ÷ dias que faltam no mês (contando hoje). Dinheiro livre = o que entrou + o salário que costuma cair e ainda não caiu − o que já saiu − as contas a pagar do mês que ainda estão em aberto. A fatura do cartão não entra nessa conta: as compras dela já contaram como gasto no dia em que foram feitas.
- **No ritmo atual** = dinheiro livre − (gasto médio por dia no mês × dias que faltam). O gasto por dia não inclui o pagamento de contas cadastradas, que já estão separadas.
- **Maior vilão do mês** = a categoria que mais passou da sua média até hoje. Se nenhuma passou, é a categoria onde mais saiu dinheiro.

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
| `HOSTS_DEV_PERMITIDOS` | não | IPs ou domínios extras que podem abrir o servidor de desenvolvimento e enviar os formulários (celular na rede, túnel HTTPS), separados por vírgula. Só vale no `npm run dev` |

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
    (app)/            telas logadas:
      inicio, gastos, ganhos, contas      as 4 abas
      novo/           lançar gasto em dinheiro (botão +)
      importar/       importar extrato OFX/CSV
      bancos/         contas e cartões, conferência de saldo, desfazer importação
      organizar/      categorizar o que ficou sem categoria
      transacao/      detalhe de uma movimentação e troca de categoria
      categoria/      movimentações de uma categoria no mês
      configuracoes/  configurações e regras aprendidas
    api/exemplos/     arquivos de exemplo para testar a importação
    manifest.ts       manifesto do PWA
    globals.css       cores do app (tokens)
  components/         anel, barra de abas, selos, ícones, partes de formulário
    charts/           rosca de categorias, colunas por mês, barras de fatia
  lib/
    auth/             senha (Argon2id), sessão, bloqueio de tentativas
    calculos/         regras de soma: resumo do mês, saque x dinheiro,
                      transferências, conferência de saldo, semáforo, análise
                      do mês, limite do dia e previsão, hábitos (com testes)
    categorizacao/    regras aprendidas, palavras-chave e sugestões (com testes)
    importacao/       leitura de OFX e CSV, bancos conhecidos, duplicatas (com testes)
    servicos/         leitura e gravação no banco: importar, lançar, corrigir
                      categoria, carregar a análise do mês
    contas/           status das contas a pagar (com testes)
    consultas.ts      leituras do banco usadas pelas telas
    validacao.ts      validação de toda entrada (zod)
    cores.ts          significado de cada cor
    frases.ts         frases curtas que acompanham cada cor (com testes)
    datas.ts          datas no horário de Brasília (com testes)
    dinheiro.ts       valores em R$ (com testes)
  proxy.ts            manda para o login quem não está logado
```

Convenções do código:

- Dinheiro sempre em **centavos** (número inteiro), para não ter erro de arredondamento.
- Datas de transações e vencimentos guardadas como texto `AAAA-MM-DD`, no horário de Brasília.
- Transferências entre as suas próprias contas (inclusive o pagamento da fatura do cartão) **não contam** como ganho nem como gasto. No cartão, contam as compras; o pagamento da fatura é só transferência, e assim nada é contado duas vezes.
- Estorno em categoria de gasto diminui o gasto daquela categoria; não vira ganho.
- Cada movimentação guarda data, valor, descrição, banco, conta, forma de pagamento, categoria e de onde veio (extrato, lançamento manual ou exemplo).

## Cores com significado fixo

| Cor | Significado |
| --- | --- |
| Verde, amarelo, vermelho | Semáforo dos **gastos**, comparado com a sua própria média |
| Cinza | Ainda aprendendo o seu padrão (primeiro mês) |
| Azul | Ganhos e entradas (e conta paga) |
| Laranja / roxo | Conta vence hoje / conta atrasada |
| Grafite | Cor de destaque da interface (botões, seletores) |
| Cores das formas de pagamento | Só nos gráficos de "Forma de pagamento", sempre com o nome escrito ao lado |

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
2. ✅ Importação OFX/CSV, categorização automática com aprendizado e lançamento manual
3. ✅ Telas Início, Gastos e Ganhos com os cálculos (limite diário, previsão, ranking, semáforo)
4. Contas a pagar, notificações push, arquivo .ics e job de lembretes
5. Relatório mensal
6. Open Finance com Pluggy

## Notas para quem for mexer no código

Este projeto usa **Next.js 16** com Cache Components ligado: as páginas logadas leem os dados dentro de um `<Suspense>`. O que mudou em relação a versões antigas está documentado em `node_modules/next/dist/docs/`. Exemplos: `middleware.ts` virou `proxy.ts`, e `next lint` foi removido, por isso o projeto usa `eslint` direto.
