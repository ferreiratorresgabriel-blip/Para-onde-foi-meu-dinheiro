// Palavras que costumam aparecer nos extratos brasileiros e a categoria provável.
// Escritas já simplificadas (minúsculas, sem acento). Um "*" no fim aceita a palavra
// como começo: "netflix*" pega "netflixcom". Quando várias batem, vale a mais longa.
// Esta lista é só o ponto de partida: cada correção sua vira uma regra que vale mais.

export const EXPENSE_KEYWORDS: Record<string, string[]> = {
  moradia: [
    "aluguel", "condominio", "taxa condominial", "iptu", "energia", "energia eletrica", "conta de luz",
    "luz", "enel", "light", "cemig", "copel", "celesc", "coelba", "celpe", "cosern", "coelce",
    "equatorial", "energisa", "neoenergia", "cpfl", "elektro", "amazonas energia", "sabesp", "cedae",
    "aguas do rio", "copasa", "sanepar", "embasa", "compesa", "caesb", "cagece", "casan", "corsan",
    "saneago", "agua e esgoto", "saneamento", "comgas", "naturgy", "gas natural", "ultragaz", "liquigas",
    "supergasbras", "internet", "fibra", "banda larga", "vivo", "claro", "tim", "oi fibra", "oi movel",
    "net servicos", "sky", "algar", "telefonica", "recarga celular", "imobiliaria", "quintoandar",
    "quinto andar", "seguro residencial", "diarista", "faxina",
  ],
  mercado: [
    "supermercado", "supermercados", "super mercado", "mercado", "mercadinho", "minimercado",
    "mini mercado", "hipermercado", "atacadao", "atacadista", "assai", "carrefour", "pao de acucar",
    "zaffari", "angeloni", "savegnago", "condor", "muffato", "bistek", "giassi", "comper", "sams club",
    "makro", "tenda atacado", "roldao", "guanabara", "prezunic", "supernosso", "super nosso", "verdemar",
    "bh supermercados", "dalben", "st marche", "hortifruti", "hortifrutti", "sacolao", "acougue", "feira",
    "quitanda", "emporio", "mercearia", "peixaria", "casa de carnes",
  ],
  "alimentacao-fora": [
    "ifood*", "ifd", "rappi*", "uber eats", "ubereats", "ze delivery", "aiqfome", "delivery", "restaurante",
    "restaurant", "rest", "lanchonete", "lanches", "lanche", "padaria", "panificadora", "panificacao",
    "confeitaria", "doceria", "pizzaria", "pizza", "hamburgueria", "burger", "burguer", "mcdonalds",
    "mc donalds", "burger king", "subway", "habibs", "giraffas", "spoleto", "outback", "madero",
    "coco bambu", "starbucks", "cafe", "cafeteria", "coffee", "sorveteria", "acai", "pastelaria", "pastel",
    "churrascaria", "sushi", "temakeria", "comida", "kfc", "popeyes", "china in box", "bobs", "dominos",
    "pizza hut",
  ],
  transporte: [
    "uber*", "uber trip", "99app", "99pop", "99 pop", "99 taxi", "99taxi", "99 tecnologia", "cabify",
    "indriver", "indrive", "taxi", "posto", "auto posto", "combustivel", "combustiveis", "gasolina", "etanol",
    "shell", "ipiranga", "petrobras", "br mania", "raizen", "estacionamento", "estapar", "zona azul",
    "sem parar", "semparar", "conectcar", "veloe", "move mais", "taggy", "pedagio", "metro", "cptm",
    "sptrans", "bilhete unico", "recarga bilhete", "onibus", "rodoviaria", "passagem", "passagens", "latam",
    "gol linhas", "azul linhas", "buser", "clickbus", "blablacar", "oficina", "mecanica", "auto pecas",
    "autopecas", "lava rapido", "lava jato", "ipva", "licenciamento", "detran", "transporte", "localiza",
    "movida", "aluguel de carro", "aluguel carro",
  ],
  saude: [
    "farmacia", "farmacias", "drogaria", "drogarias", "droga raia", "drogasil", "pague menos", "panvel",
    "drogarias pacheco", "drogaria araujo", "drogaria sao paulo", "ultrafarma", "extrafarma", "unimed",
    "amil", "hapvida", "notredame", "notre dame", "intermedica", "sulamerica saude", "bradesco saude",
    "porto saude", "golden cross", "prevent senior", "plano de saude", "laboratorio", "clinica", "hospital",
    "consultorio", "medico", "medica", "dentista", "odonto", "odontologia", "psicologo", "psicologa",
    "psicologia", "terapia", "fisioterapia", "exame", "exames", "academia", "smart fit", "smartfit",
    "bodytech", "bluefit", "selfit", "gympass", "wellhub", "totalpass", "crossfit", "pilates", "otica",
    "oticas",
  ],
  educacao: [
    "escola", "colegio", "faculdade", "universidade", "univ", "curso", "cursos", "idiomas", "ingles",
    "wizard", "ccaa", "fisk", "cultura inglesa", "cna idiomas", "kumon", "udemy", "alura", "coursera",
    "duolingo", "livraria", "livro", "livros", "estante virtual", "material escolar", "mensalidade escolar",
    "matricula", "apostila", "descomplica",
  ],
  lazer: [
    "cinema", "cinemark", "cinepolis", "kinoplex", "ingresso", "ingressos", "sympla", "eventim",
    "ticketmaster", "teatro", "show", "parque", "museu", "zoologico", "clube", "bar", "boteco", "choperia",
    "chopp", "cervejaria", "pub", "balada", "steam", "playstation", "psn", "xbox", "nintendo", "epic games",
    "riot games", "jogo", "jogos", "game", "games", "hotel", "hoteis", "pousada", "airbnb", "booking",
    "decolar", "cvc", "turismo", "hostel", "boliche", "karaoke", "festa",
  ],
  assinaturas: [
    "netflix*", "spotify*", "deezer", "amazon prime", "amazonprime", "prime video", "primevideo", "disney",
    "disneyplus", "disney plus", "star plus", "hbo", "hbo max", "hbomax", "globoplay", "paramount",
    "crunchyroll", "apple com bill", "apple music", "apple tv", "itunes", "icloud", "google one",
    "google storage", "youtube premium", "youtubepremium", "youtube music", "microsoft 365", "office 365",
    "adobe", "canva", "dropbox", "game pass", "xbox game pass", "playstation plus", "ps plus", "tidal",
    "audible", "kindle unlimited", "skeelo", "tinder", "bumble", "linkedin premium", "assinatura",
    "assinaturas", "streaming", "armazenamento", "nuvem", "chatgpt", "openai",
  ],
  compras: [
    "amazon*", "amzn", "mercado livre", "mercadolivre*", "mercadolibre", "magalu", "magazine luiza",
    "magazineluiza", "americanas", "submarino", "shoptime", "shopee*", "aliexpress*", "shein", "temu",
    "renner", "riachuelo", "lojas marisa", "zara", "hering", "cea", "c a modas", "casas bahia",
    "ponto frio", "pontofrio", "fast shop", "kabum", "centauro", "netshoes", "decathlon", "leroy merlin",
    "telhanorte", "tok stok", "tokstok", "camicado", "havan", "magazine", "loja", "lojas", "moda", "roupas",
    "calcados", "sapataria", "papelaria", "pet shop", "petshop", "petz", "cobasi", "petlove", "eletro",
    "eletronicos", "informatica", "presente", "presentes", "perfumaria", "boticario", "natura", "sephora",
    "cosmeticos", "joalheria", "relojoaria",
  ],
  "dividas-juros": [
    "juros", "iof", "multa", "mora", "encargos", "encargo", "tarifa", "tarifas", "tar", "anuidade",
    "cesta de servicos", "pacote de servicos", "pacote servicos", "manutencao de conta", "emprestimo",
    "financiamento", "consignado", "cheque especial", "limite especial", "rotativo",
    "parcelamento de fatura", "parcelamento fatura", "seguro prestamista", "credito pessoal", "acordo",
    "renegociacao", "serasa", "custas",
  ],
  saques: ["saque", "saques", "saq", "banco24horas", "banco 24 horas", "banco 24h"],
};

export const INCOME_KEYWORDS: Record<string, string[]> = {
  salario: [
    "salario", "salarios", "folha", "folha de pagamento", "pagto salario", "credito salario", "proventos",
    "vencimentos", "adiantamento salarial", "adiantamento", "decimo terceiro", "13o salario", "ferias", "plr",
    "pro labore", "prolabore", "aposentadoria", "inss", "beneficio",
  ],
  "transferencia-recebida": [
    "ted recebida", "doc recebido", "transf recebida", "transferencia recebida", "ted credito",
    "credito ted", "credito doc", "tev recebida",
  ],
  rendimentos: [
    "rendimento", "rendimentos", "rend pago", "rend", "remuneracao", "remun", "juros", "dividendo",
    "dividendos", "jcp", "juros sobre capital",
  ],
  "outros-ganhos": ["cashback", "premio", "premiacao", "sorteio", "restituicao"],
};

/** Intermediários de pagamento: o nome da loja vem depois deles. Saem da descrição antes de procurar. */
export const NEUTRAL_WORDS = [
  "mercado pago", "mercadopago", "pagseguro", "pag seguro", "picpay", "paypal", "sumup", "infinitepay",
];

/** Transferência entre minhas contas: fatura do cartão, aplicação, resgate, poupança. */
export const TRANSFER_WORDS = [
  "pagamento fatura", "pagto fatura", "pgto fatura", "pag fatura", "pagamento de fatura",
  "pagamento da fatura", "fatura cartao", "fatura do cartao", "fatura de cartao", "pagamento cartao",
  "pagto cartao", "pgto cartao", "pag cartao credito", "transf entre contas", "transferencia entre contas",
  "mesma titularidade", "aplicacao", "aplic", "resgate", "resg", "poupanca", "investimento",
  "investimentos", "cdb", "lci", "lca", "tesouro direto", "corretora",
];

/** Rendimento não é transferência, mesmo quando fala de poupança ou aplicação. */
export const YIELD_WORDS = [
  "rendimento", "rendimentos", "rend", "remuneracao", "remun", "juros", "dividendo", "dividendos", "jcp",
  "proventos",
];

/** Entrada na fatura do cartão que é o pagamento dela. */
export const CARD_PAYMENT_WORDS = ["pagamento", "pagto", "pgto", "payment", "pag fatura"];

/** Dinheiro que voltou de uma compra: diminui o gasto, não é ganho. */
export const REFUND_WORDS = [
  "estorno", "estornado", "estornada", "devolucao", "devolvido", "cancelamento", "cancelado", "chargeback",
  "reembolso", "ressarcimento",
];

/** Custos de investimento (impostos e taxas). */
export const INVESTMENT_COST_WORDS = [
  "iof", "ir", "irrf", "imposto", "taxa", "custodia", "tarifa", "corretagem", "emolumentos",
];

// ---- Forma de pagamento ----
export const WITHDRAWAL_WORDS = ["saque", "saques", "saq", "banco24horas", "banco 24 horas", "atm"];
export const BOLETO_WORDS = [
  "boleto", "boletos", "pagto titulo", "pag titulo", "pagamento titulo", "pagamento de titulo", "titulo",
  "titulos", "cobranca", "convenio", "pagto conta", "pagamento de conta", "pag conta",
];
export const TRANSFER_METHOD_WORDS = ["ted", "doc", "tef", "tev", "transf", "transferencia", "transferencias"];
export const DEBIT_WORDS = ["debito", "deb", "compra", "visa electron", "maestro"];
