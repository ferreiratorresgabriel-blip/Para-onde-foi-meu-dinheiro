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
   - **iPhone (Safari):** Compartilhar → Adicionar à Tela de Início. O iPhone só recebe notificações de apps adicionados à tela inicial (iOS 16.4 ou mais novo).
   - **Android (Chrome):** menu ⋮ → Instalar app.
4. Para os lembretes: rode `npm run chaves` uma vez no computador (veja [Lembretes no celular](#lembretes-no-celular)), reinicie o `npm run dev`, abra o app instalado e toque em **Ativar lembretes** na aba Contas.

## Ligar o conselheiro (Claude)

O [conselheiro](#conselheiro-com-a-claude) usa a API da Claude, da Anthropic. É opcional: sem ele, o resto do app funciona igual. A API usa uma conta do **Console da Claude**, que é separada da assinatura do claude.ai e tem cobrança própria (os planos Max, Ultra e Team incluem créditos de API).

**No seu computador, o mais simples é entrar pelo navegador**, sem criar chave:

1. Instale a ferramenta de linha de comando `ant`:
   - macOS: `brew install anthropics/tap/ant`
   - com o Go instalado: `go install github.com/anthropics/anthropic-cli/v2/cmd/ant@latest`
   - Linux: o comando da página de início rápido da CLI, em platform.claude.com
2. Rode `ant auth login` e entre com a sua conta do Console.
3. Reinicie o app (`npm run dev`).

> Se você usa o **Claude Code** no mesmo computador e ele avisar que o `/login` dele está expirando ou terminou, rode `/login` no Claude Code antes. Senão, o Claude Code pode passar a usar o login do `ant` sem perguntar, mandando a conversa para a organização do Console e cobrando por lá.

**Num servidor, ou se preferir uma chave:** crie uma em https://platform.claude.com/keys/api-keys, cole no `.env` em `ANTHROPIC_API_KEY` e reinicie o app. No servidor, use sempre a chave (não copie o login do seu computador).

Para conferir, abra **Configurações → Conselheiro**: "Desligado: veja como ligar a Claude" quer dizer que o app não achou nem a chave nem o login.

**Quanto custa:** o app usa o modelo Claude Opus 5.5 (US$ 4 por milhão de tokens de entrada e US$ 20 por milhão de saída, no preço de dezembro de 2026). Uma análise do dia usa alguns milhares de tokens e costuma ficar entre US$ 0,05 e US$ 0,15; uma pergunta, alguns centavos de dólar. O app limita a 6 análises e 30 perguntas por dia.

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

- **Início**: o anel mostra quanto **sobrou** (ou faltou) no mês até agora, na cor do semáforo. Embaixo dele, o que entrou (azul) e o que saiu, quanto você **pode gastar hoje**, como o mês fecha **no ritmo atual** e o **maior vilão do mês**. Se houver conta atrasada ou vencendo hoje (ou se o saldo não cobrir as contas da semana), um aviso aparece no topo.
- **Gastos**: a frase do topo diz onde foi a maior parte do dinheiro. A rosca mostra cada categoria; toque numa fatia para ver o valor e abrir as movimentações (da maior para a menor). Na lista, cada categoria tem valor, % do total, a comparação com o mês anterior e a cor do semáforo com uma frase curta. Em **Forma de pagamento** aparecem Pix, crédito, débito, boleto, saque etc. Mais abaixo ficam as **assinaturas** (quanto custam por mês e por ano) e os **gastinhos** que se repetem.
- **Ganhos**: quanto entrou no mês, de onde veio (salário, Pix recebido, rendimentos...) e as colunas dos últimos 6 meses, sempre em azul.
- Use os botões **‹ mês** e **mês ›** para ver meses anteriores.
- O semáforo pode ser ajustado em **Configurações → O que cada cor quer dizer → Ajustar quando muda de cor**.

### Contas a pagar

Na aba **Contas**:

- No topo, quanto vence nos **próximos 7 dias** e **até o fim do mês** (sempre somando as atrasadas).
- O **calendário dos próximos 30 dias**: os dias pintados têm conta (laranja = vence hoje, cinza = a vencer, azul = paga) e, à direita, o total de cada semana. Tocar num dia leva até a conta na lista.
- A **lista por data**: atrasadas primeiro (roxo, com ícone de alerta), depois cada dia. Cada conta tem o botão **Marcar como paga**, com **Desfazer** no aviso que aparece.
- Se o saldo de hoje (conta corrente, poupança e dinheiro), menos o que você costuma gastar em 7 dias, não paga as contas da semana, aparece o aviso **"O saldo pode não cobrir as contas da semana"** (também no Início e, com os lembretes ligados, como notificação a cada 3 dias no máximo).

**Cadastrar** (botão **Nova conta**): nome, valor, vencimento, se **repete todo mês** e quando **avisar** (no dia, 1, 2, 3, 5 ou 7 dias antes, ou não avisar). Se o nome tiver "fatura" ou "cartão", o app já marca **É a fatura de um cartão**: a fatura não entra no "pode gastar hoje", porque as compras do cartão já contaram como gasto.

O que o app faz sozinho:

- **Baixa automática:** ao importar um extrato, o app procura o pagamento de cada conta em aberto (valor parecido, perto do vencimento, nome ou descrição parecidos) e marca como paga. Depois da primeira vez ele aprende como aquele pagamento aparece no extrato.
- **Conta do mês seguinte:** quando uma conta que se repete é paga (à mão ou pela baixa automática), a do mês seguinte entra na lista, no mesmo dia do mês (uma conta do dia 31 vira dia 28 em fevereiro e volta para 31 depois).
- **"Parece conta fixa":** pagamentos por boleto, Pix, transferência ou débito automático que aparecem todo mês, perto do mesmo dia e com valor parecido, viram sugestão. **Cadastrar** cria a conta que se repete; **Não é conta** faz a sugestão sumir de vez.

Em cada conta: **Marcar como paga** (ou **Desfazer pagamento**), **Lembrar mais tarde**, **Editar**, **Apagar** e **Pôr na agenda**: um arquivo `.ics` para a agenda do celular (com alarme no dia e com a antecedência escolhida, repetindo todo mês) ou o link para o Google Agenda.

### Lembretes no celular

1. No computador, na pasta do projeto: `npm run chaves`. Ele cria as chaves das notificações (`VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY`) e a `CRON_SECRET` direto no `.env`, sem mostrar os valores. Ponha seu e-mail em `VAPID_SUBJECT` (`mailto:voce@seuemail.com`): o serviço de notificações da Apple exige um contato válido.
2. Reinicie o app.
3. No celular, abra o app **pelo endereço com HTTPS** (veja [Testar no celular](#testar-no-celular)). No iPhone, **instale na tela de início primeiro** e abra pelo ícone.
4. Na aba **Contas**, toque em **Ativar lembretes** e aceite o pedido do celular. Em **Configurações → Lembretes das contas** dá para mandar um teste, desativar e mudar a hora.

Como os lembretes funcionam:

- Para cada conta: um aviso com a antecedência escolhida (1 dia antes, por padrão), outro **no dia** e, se não for paga, **um por dia** até você pagar ou adiar. Sempre a partir das **8h** (horário de Brasília, ajustável) e nunca depois das 22h.
- No aviso, **Já paguei** marca a conta como paga e **Lembrar mais tarde** segura os avisos daquela conta por 3 horas. No iPhone esses botões não aparecem na notificação: tocar nela abre a conta com os mesmos dois botões.
- O app confere os lembretes **a cada 5 minutos** enquanto estiver rodando (dá para mudar em `INTERVALO_TAREFAS_MINUTOS`). Se o computador ou servidor estiver desligado, os avisos saem quando ele voltar.
- Não quer notificação? Use **Pôr na agenda** em cada conta: a agenda do celular avisa sozinha.

### Relatório do mês

No dia 1º sai o relatório do mês que acabou. Onde ele aparece:

- no **Início**, do dia 1º ao dia 5, no lugar do "maior vilão do mês";
- como **notificação** no dia 1º, a partir da hora dos lembretes ("Seu relatório de novembro chegou"), se os lembretes estiverem ligados;
- sempre em **Configurações → Relatório do mês** e, na aba **Gastos**, quando você olha um mês que já fechou.

São 5 cartões, que você passa com o dedo para o lado (ou pelas setas e pontinhos embaixo):

1. **Em resumo**: quanto entrou, quanto saiu e quanto sobrou ou faltou, com a cor do semáforo e a frase "Para cada R$ 100 que entrou, saiu R$ 104".
2. **Para onde mais foi**: as 3 categorias que mais levaram dinheiro e quanto elas pesaram no total.
3. **Comparado com o mês anterior**: entrou, saiu e o fim do mês lado a lado, e o que mais subiu e mais caiu.
4. **Semáforo do mês**: quantas categorias ficaram acima, na e abaixo da sua média, com os nomes. As vermelhas vêm primeiro: é onde cortar faz mais diferença.
5. **Contas do mês**: quantas contas a pagar foram pagas em dia e quais atrasaram (e quantos dias).

Embaixo dos cartões, **Por que não sobrou dinheiro** (ou **Por que sobrou pouco**, ou **Onde dá para guardar mais**, conforme o mês) explica o mês em poucas frases e sugere **até 3 cortes**, do que mais rende para o que menos, cada um com quanto deixa a mais por mês. No fim, quanto os cortes juntos deixam por mês e se isso basta para fechar no azul.

**PDF:** o botão de baixar, no topo, gera o relatório completo para guardar ou imprimir (com a tabela de todas as categorias). Use **‹ mês** para ver os relatórios dos meses anteriores. O mês que ainda está em andamento não tem relatório: ele fica no Início e nas abas.

### Conselheiro com a Claude

Toque no botão de estrelinhas no topo do **Início** (ou em **Configurações → Conselheiro**). Na primeira vez do dia, a Claude lê os seus números e escreve a **análise de hoje** (pode levar até dois minutos):

- uma frase de como o mês está, com o número mais importante;
- **O que eu vi**: até 4 observações, do que mais pesa no fim do mês para o que menos pesa, marcadas como "indo bem", "atenção" ou "dica";
- **Para os próximos 7 dias**: até 3 ações concretas, com quanto cada uma deixa no bolso quando dá para calcular.

Embaixo, em **Pergunte sobre o seu dinheiro**, você conversa com ela ("Dá para pagar as contas e ainda sair no sábado?"), com 3 perguntas sugeridas para começar. A conversa fica guardada até você tocar em **Apagar a conversa**.

- A análise fica pronta para o dia todo. Se os seus números mudarem depois (um extrato importado, um gasto lançado, uma conta paga), aparece **Analisar de novo**.
- Limites por dia: 6 análises e 30 perguntas. Análises e conversas com mais de 60 dias são apagadas.
- **O que a Claude recebe** (no fim da tela) mostra exatamente o resumo que vai para ela: os totais do mês, as categorias com o semáforo, as formas de pagamento, de onde veio o dinheiro, os meses anteriores, as assinaturas, os gastinhos frequentes, juros e tarifas, as contas a pagar dos próximos 30 dias e o último relatório do mês. Das assinaturas e dos gastinhos vai só o nome curto do lugar (como "Padaria"). Não vão as descrições das movimentações, nomes de quem recebeu ou mandou Pix, nomes de bancos, números de conta, saldos nem a sua senha.
- Se a Claude recusar um pedido pelas regras de segurança dela, a própria API tenta de novo num modelo de resgate (o recurso de *fallbacks* da Anthropic, já ligado no app), e a resposta chega normalmente.
- A Claude usa só os números do app e não recomenda bancos, investimentos ou produtos específicos.

## Como o app calcula

- **Semáforo**: o gasto é comparado com a **sua média** dos últimos 3 meses completos (ou os que existirem), sempre **até o mesmo dia do mês**: no dia 10, o que você gastou até o dia 10 contra o que costuma gastar até o dia 10. Abaixo de 90% da média é verde, entre 90% e 110% é amarelo, acima de 110% é vermelho (os limites são ajustáveis). No primeiro mês tudo fica cinza: "Ainda estou aprendendo seu padrão". Vale para o anel, o total, cada categoria e o limite do dia. "Sem categoria" fica de fora da comparação.
- **Hoje você pode gastar** = dinheiro livre ÷ dias que faltam no mês (contando hoje). Dinheiro livre = o que entrou + o salário que costuma cair e ainda não caiu − o que já saiu − as contas a pagar do mês que ainda estão em aberto. A fatura do cartão não entra nessa conta: as compras dela já contaram como gasto no dia em que foram feitas.
- **No ritmo atual** = dinheiro livre − (gasto médio por dia no mês × dias que faltam). O gasto por dia não inclui o pagamento de contas cadastradas, que já estão separadas.
- **Maior vilão do mês** = a categoria que mais passou da sua média até hoje. Se nenhuma passou, é a categoria onde mais saiu dinheiro.
- **O saldo cobre a semana?** Saldo previsto = saldo de hoje nas contas corrente, poupança e dinheiro − (gasto médio por dia no mês que sai da conta × 7). As compras no cartão ficam de fora, porque só saem da conta quando a fatura é paga, e a fatura já está nas contas. Se as contas em aberto dos próximos 7 dias (com as atrasadas) passam do saldo previsto, o app avisa quanto falta.
- **Relatório do mês**: os totais e o semáforo são os do mês inteiro, comparados com a sua média dos 3 meses anteriores (como na aba Gastos). Uma conta a pagar fica **em dia** quando foi paga até o vencimento; as que venceram no mês e não foram pagas aparecem como "ainda não foi paga".
- **Cortes sugeridos** (nunca dois na mesma categoria, para não contar o mesmo dinheiro duas vezes, e só a partir de R$ 10):
  - categoria **vermelha**: o quanto passou da sua média;
  - **juros e tarifas do banco** (juros, IOF, multa, anuidade, cheque especial, rotativo, pacote de serviços): o total do mês;
  - **assinaturas**: o preço da mais cara;
  - **gastinhos** (compras pequenas e frequentes no mesmo lugar): metade do que somaram;
  - se ainda faltar sugestão, **10% a menos** nas categorias de gasto livre (mercado, comer fora, lazer, compras, transporte, outros).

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
| `npm run chaves` | Cria no `.env` as chaves das notificações e a `CRON_SECRET` (só as que faltam; nunca mostra os valores) |

## Variáveis do `.env`

| Variável | Obrigatória | Para que serve |
| --- | --- | --- |
| `DATABASE_URL` | não | Caminho do banco SQLite. Sem ela, o app usa `file:./dev.db` |
| `HOSTS_DEV_PERMITIDOS` | não | IPs ou domínios extras que podem abrir o servidor de desenvolvimento e enviar os formulários (celular na rede, túnel HTTPS), separados por vírgula. Só vale no `npm run dev` |
| `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` | para os lembretes | Chaves das notificações push. Crie com `npm run chaves`. Sem elas o app funciona, só não manda notificação |
| `VAPID_SUBJECT` | recomendada | Contato do dono do app para os serviços de notificação, como `mailto:voce@seuemail.com` |
| `CRON_SECRET` | não | Senha da rota `/api/cron`, para um agendador de fora rodar as tarefas (mínimo 16 caracteres). Sem ela, a rota fica desligada |
| `INTERVALO_TAREFAS_MINUTOS` | não | De quantos em quantos minutos o app confere os lembretes (1 a 60; padrão 5) |
| `TAREFAS_AUTOMATICAS` | não | `desligadas` para o app não rodar as tarefas sozinho (quando só o `/api/cron` deve rodá-las) |
| `ANTHROPIC_API_KEY` | para o conselheiro | Chave da API da Claude, criada em https://platform.claude.com/keys/api-keys. Não precisa se você entrou com `ant auth login` no computador do app. Sem chave nem login, o conselheiro fica desligado e o resto funciona |

A etapa 6 acrescenta as credenciais do Open Finance. Todas as chaves ficam só no `.env`, que nunca vai para o git.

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
  sw.js               service worker: instalação do app e notificações
                      (botões "Já paguei" e "Lembrar mais tarde")
  icons/              ícones do app
scripts/
  senha.ts            npm run senha
  chaves.ts           npm run chaves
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
      contas/         lista, calendário, cadastro, detalhe e .ics das contas a pagar
      relatorio/      relatório do mês (cartões) e o PDF
      conselheiro/    análise do dia e perguntas, com a Claude
      configuracoes/  configurações, lembretes e regras aprendidas
    api/exemplos/     arquivos de exemplo para testar a importação
    api/cron/         tarefas automáticas para um agendador de fora (com CRON_SECRET)
    api/lembretes/    botões da notificação (precisa estar logado)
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
                      categoria, análise do mês, contas a pagar, notificações,
                      lembretes, relatório do mês, conselheiro e tarefas
                      automáticas
    contas/           contas a pagar (com testes): status, quando lembrar,
                      baixa automática, sugestões, calendário, cobertura da
                      semana, lista e arquivo .ics
    relatorio/        relatório do mês (com testes): totais, top 3, comparação,
                      semáforo, contas em dia, "por que não sobrou", cortes
                      sugeridos, aviso do dia 1º e o PDF
    pdf/              gerador de PDF simples, sem dependências (com testes)
    ia/               conselheiro com a Claude (com testes): o resumo dos números
                      que vai para a IA, os pedidos à API, as respostas e os erros
    config.ts         lê as chaves do .env (sem nunca mostrar os valores)
    consultas.ts      leituras do banco usadas pelas telas
    validacao.ts      validação de toda entrada (zod)
    cores.ts          significado de cada cor
    frases.ts         frases curtas que acompanham cada cor (com testes)
    datas.ts          datas no horário de Brasília (com testes)
    dinheiro.ts       valores em R$ (com testes)
  proxy.ts            manda para o login quem não está logado
  instrumentation.ts  liga as tarefas automáticas quando o servidor começa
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
- Notificações: o conteúdo vai criptografado até o aparelho (padrão Web Push). O servidor só guarda o endereço e as chaves públicas de cada aparelho que ativou; aparelhos que saíram são apagados sozinhos.
- Os botões da notificação só funcionam com a sessão do app, da própria origem e em JSON. A rota `/api/cron` exige a `CRON_SECRET` (comparada em tempo constante) e fica desligada sem ela.
- Conselheiro: a Claude recebe só o resumo que aparece em "O que a Claude recebe" (totais e rótulos curtos), marcado como dado para que nada escrito nele vire instrução. A chave da API fica só no `.env`; quando a API falha, o log mostra só o motivo e o código HTTP, nunca a pergunta, a resposta ou os números.

## Produção

```bash
npm run build
npm start
```

- Precisa de HTTPS (o cookie de sessão é `Secure` em produção).
- O SQLite é um arquivo: use um servidor com disco permanente (VPS, ou Railway/Fly com volume). Plataformas sem disco permanente, como a Vercel, não servem.
- Backup = copiar o arquivo do banco (`dev.db` ou o que estiver em `DATABASE_URL`).
- **Tarefas automáticas** (lembretes das contas e o aviso do relatório no dia 1º): rodam dentro do próprio servidor, a cada 5 minutos, sem configurar nada. Se preferir um agendador de fora (o cron do servidor, por exemplo), ponha `TAREFAS_AUTOMATICAS="desligadas"` e chame a rota a cada 5 minutos:

  ```bash
  curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://seu-endereco/api/cron
  ```
- **Conselheiro:** no servidor, use `ANTHROPIC_API_KEY` no `.env` (veja [Ligar o conselheiro](#ligar-o-conselheiro-claude)).
- Depois de atualizar o código: `npm install`, `npm run db:deploy` (aplica as migrações novas) e reinicie o app.

## Etapas do projeto

1. ✅ Projeto base: estrutura, banco, login, layout com 4 abas, sistema de cores, PWA e dados de exemplo
2. ✅ Importação OFX/CSV, categorização automática com aprendizado e lançamento manual
3. ✅ Telas Início, Gastos e Ganhos com os cálculos (limite diário, previsão, ranking, semáforo)
4. ✅ Contas a pagar, notificações push, arquivo .ics e lembretes automáticos
5. ✅ Relatório do mês com cartões, "por que não sobrou dinheiro", cortes sugeridos, PDF e aviso no dia 1º
6. Open Finance com Pluggy

Extra: ✅ Conselheiro com a Claude: análise do dia e perguntas sobre o seu dinheiro.

## Notas para quem for mexer no código

Este projeto usa **Next.js 16** com Cache Components ligado: as páginas logadas leem os dados dentro de um `<Suspense>`. O que mudou em relação a versões antigas está documentado em `node_modules/next/dist/docs/`. Exemplos: `middleware.ts` virou `proxy.ts`, e `next lint` foi removido, por isso o projeto usa `eslint` direto.
