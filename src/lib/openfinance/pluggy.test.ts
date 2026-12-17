import { describe, expect, it } from "vitest";
import { createPluggyProvider, toProviderAccount, toProviderItem, toProviderTransaction } from "./pluggy";
import { ProviderError } from "./tipos";

const API = "https://api.exemplo.test";
const SECRET = "segredo-de-teste-123";

type Call = { method: string; url: URL; headers: Record<string, string>; body: unknown };
type Reply = { status?: number; json?: unknown; text?: string; fail?: boolean };

/** fetch falso: responde pela rota ("GET /accounts") e guarda cada pedido. */
function fakeFetch(routes: Record<string, Reply | Reply[]>) {
  const calls: Call[] = [];
  const fetchFn = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, headers: (init?.headers ?? {}) as Record<string, string>, body });
    const route = routes[`${method} ${url.pathname}`];
    const reply = Array.isArray(route) ? (route.length > 1 ? route.shift()! : route[0]) : route;
    if (!reply) return new Response("{}", { status: 404 });
    if (reply.fail) throw new TypeError("fetch failed");
    const text = reply.text ?? (reply.json === undefined ? "" : JSON.stringify(reply.json));
    return new Response(text || null, { status: reply.status ?? 200 });
  };
  return { calls, fetch: fetchFn as typeof fetch };
}

function provider(routes: Record<string, Reply | Reply[]>, now?: () => number) {
  const fake = fakeFetch({ "POST /auth": { json: { apiKey: "chave-1" } }, ...routes });
  return { ...fake, provider: createPluggyProvider({ clientId: "id-teste", clientSecret: SECRET, apiUrl: API, fetch: fake.fetch, now }) };
}

describe("chave de acesso", () => {
  it("pede a chave uma vez, manda no cabeçalho X-API-KEY e reaproveita", async () => {
    const { calls, provider: p } = provider({ "GET /items/abc": { json: { id: "abc", status: "UPDATED" } } });
    await p.item("abc");
    await p.item("abc");
    expect(calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual(["POST /auth", "GET /items/abc", "GET /items/abc"]);
    expect(calls[0].body).toEqual({ clientId: "id-teste", clientSecret: SECRET });
    expect(calls[0].headers["X-API-KEY"]).toBeUndefined();
    expect(calls[1].headers["X-API-KEY"]).toBe("chave-1");
  });

  it("renova a chave antes de vencer (2 horas)", async () => {
    let now = 0;
    const { calls, provider: p } = provider(
      {
        "POST /auth": [{ json: { apiKey: "chave-1" } }, { json: { apiKey: "chave-2" } }],
        "GET /items/abc": { json: { id: "abc", status: "UPDATED" } },
      },
      () => now,
    );
    await p.item("abc");
    now = 101 * 60_000;
    await p.item("abc");
    expect(calls.filter((c) => c.url.pathname === "/auth")).toHaveLength(2);
    expect(calls.at(-1)!.headers["X-API-KEY"]).toBe("chave-2");
  });

  it("chave recusada no meio do caminho: pede outra e tenta uma vez de novo", async () => {
    const { calls, provider: p } = provider({
      "POST /auth": [{ json: { apiKey: "chave-1" } }, { json: { apiKey: "chave-2" } }],
      "GET /items/abc": [{ status: 401 }, { json: { id: "abc", status: "UPDATED" } }],
    });
    await expect(p.item("abc")).resolves.toMatchObject({ id: "abc" });
    expect(calls.map((c) => c.headers["X-API-KEY"] ?? "-")).toEqual(["-", "chave-1", "-", "chave-2"]);
  });

  it("chaves erradas viram erro 'credenciais', sem repetir e sem o segredo na mensagem", async () => {
    const { calls, provider: p } = provider({ "POST /auth": { status: 403, json: { message: "bad" } } });
    const error = await p.item("abc").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect((error as ProviderError).kind).toBe("credenciais");
    expect((error as ProviderError).message).not.toContain(SECRET);
    expect(calls).toHaveLength(1);
  });
});

describe("erros", () => {
  it.each([
    [404, "nao-encontrado"],
    [400, "recusado"],
    [429, "limite"],
    [503, "fora-do-ar"],
  ])("HTTP %i vira '%s'", async (status, kind) => {
    const { provider: p } = provider({ "GET /items/abc": { status } });
    await expect(p.item("abc")).rejects.toMatchObject({ kind, status });
  });

  it("sem internet vira 'sem-conexao'", async () => {
    const { provider: p } = provider({ "GET /items/abc": { fail: true } });
    await expect(p.item("abc")).rejects.toMatchObject({ kind: "sem-conexao" });
  });

  it("resposta que não é JSON (ou fora do formato) vira 'resposta-invalida'", async () => {
    const { provider: p } = provider({ "GET /items/abc": { text: "<html>" }, "GET /accounts": { json: { nada: 1 } } });
    await expect(p.item("abc")).rejects.toMatchObject({ kind: "resposta-invalida" });
    await expect(p.accounts("abc")).rejects.toMatchObject({ kind: "resposta-invalida" });
  });

  it("apagar uma conexão que já não existe não é erro", async () => {
    const { calls, provider: p } = provider({ "DELETE /items/abc": { status: 404 } });
    await expect(p.deleteItem("abc")).resolves.toBeUndefined();
    expect(calls.at(-1)!.method).toBe("DELETE");
  });
});

describe("pedidos", () => {
  it("token da janela de conexão: evita conexões repetidas e aceita reconectar um item", async () => {
    const { calls, provider: p } = provider({ "POST /connect_token": { json: { accessToken: "tok" } } });
    expect(await p.connectToken()).toBe("tok");
    expect(await p.connectToken("item-1")).toBe("tok");
    expect(calls[1].body).toEqual({ options: { clientUserId: "para-onde-foi-meu-dinheiro", avoidDuplicates: true } });
    expect(calls[2].body).toMatchObject({ itemId: "item-1" });
  });

  it("pedir dados novos é um PATCH no item", async () => {
    const { calls, provider: p } = provider({ "PATCH /items/a%2Fb": { json: { id: "a/b", status: "UPDATING" } } });
    const item = await p.requestUpdate("a/b");
    expect(item.status).toBe("UPDATING");
    expect(calls.at(-1)!.url.pathname).toBe("/items/a%2Fb");
    expect(calls.at(-1)!.body).toEqual({ id: "a/b" });
  });

  it("contas do item, sem as inválidas", async () => {
    const { calls, provider: p } = provider({
      "GET /accounts": {
        json: {
          results: [
            { id: "c1", type: "BANK", subtype: "CHECKING_ACCOUNT", name: "Conta Corrente 12345-6", balance: 1520.37 },
            { id: "c2", type: "CREDIT", subtype: "CREDIT_CARD", name: "Cartão", marketingName: "Gold", balance: 800 },
            { type: "BANK" },
          ],
        },
      },
    });
    const accounts = await p.accounts("item-1");
    expect(calls.at(-1)!.url.searchParams.get("itemId")).toBe("item-1");
    expect(accounts).toEqual([
      { id: "c1", name: "Conta Corrente", type: "CHECKING", balanceCents: 152037 },
      { id: "c2", name: "Gold", type: "CREDIT_CARD", balanceCents: null },
    ]);
  });

  it("movimentações: segue as páginas pelo 'after' e descarta o que cai fora do período", async () => {
    const page1 = {
      results: [
        { id: "t1", date: "2026-12-01T00:00:00.000Z", description: "Mercado Bom", type: "DEBIT", amount: 52.3 },
        { id: "t0", date: "2026-11-29T00:00:00.000Z", description: "Antes do período", type: "DEBIT", amount: 10 },
      ],
      next: `${API}/v2/transactions?accountId=c1&after=cursor-2`,
    };
    const page2 = {
      results: [{ id: "t2", date: "2026-12-02T00:00:00.000Z", description: "Salário", type: "CREDIT", amount: 5000 }],
      next: null,
    };
    const { calls, provider: p } = provider({ "GET /v2/transactions": [{ json: page1 }, { json: page2 }] });
    const txs = await p.transactions("c1", "2026-12-01", "2026-12-17");
    expect(txs.map((t) => [t.id, t.amountCents])).toEqual([
      ["t1", -5230],
      ["t2", 500000],
    ]);
    const [first, second] = calls.filter((c) => c.url.pathname === "/v2/transactions").map((c) => c.url.searchParams);
    expect(first.get("dateFrom")).toBe("2026-12-01");
    expect(first.get("dateTo")).toBe("2026-12-18");
    expect(first.get("after")).toBeNull();
    expect(second.get("after")).toBe("cursor-2");
  });
});

describe("conversões", () => {
  it("item: nome do banco e situação desconhecida vira desatualizada", () => {
    expect(
      toProviderItem({
        id: "i1",
        status: "UPDATED",
        executionStatus: "SUCCESS",
        connector: { name: " Banco Alfa " },
        lastUpdatedAt: "2026-12-17T10:00:00.000Z",
        consentExpiresAt: null,
      }),
    ).toEqual({
      id: "i1",
      institution: "Banco Alfa",
      status: "UPDATED",
      executionStatus: "SUCCESS",
      lastUpdatedAt: new Date("2026-12-17T10:00:00.000Z"),
      consentExpiresAt: null,
    });
    expect(toProviderItem({ id: "i2", status: "ALGO_NOVO" })).toMatchObject({ status: "OUTDATED", institution: "Banco" });
    expect(() => toProviderItem({ status: "UPDATED" })).toThrow(ProviderError);
  });

  it("conta: poupança, nome padrão e saldo em centavos", () => {
    expect(toProviderAccount({ id: "p1", type: "BANK", subtype: "SAVINGS_ACCOUNT", name: "", balance: 0.1 })).toEqual({
      id: "p1",
      name: "Poupança",
      type: "SAVINGS",
      balanceCents: 10,
    });
    expect(toProviderAccount({ id: "x", type: "BANK", balance: "100" })).toBeNull();
  });

  it("sinal vem do tipo: DEBIT saiu, CREDIT entrou (também no cartão)", () => {
    const base = { id: "t", date: "2026-12-10", description: "Loja" };
    expect(toProviderTransaction({ ...base, type: "DEBIT", amount: 30 })?.amountCents).toBe(-3000);
    expect(toProviderTransaction({ ...base, type: "DEBIT", amount: -30 })?.amountCents).toBe(-3000);
    expect(toProviderTransaction({ ...base, type: "CREDIT", amount: -30 })?.amountCents).toBe(3000);
    expect(toProviderTransaction({ ...base, type: "DEBIT", amount: 0 })).toBeNull();
    expect(toProviderTransaction({ ...base, date: "ontem", type: "DEBIT", amount: 1 })).toBeNull();
  });

  it("data com hora vale o dia em Brasília", () => {
    const tx = toProviderTransaction({ id: "t", date: "2026-12-16T01:30:00.000Z", description: "Pix", type: "DEBIT", amount: 5 });
    expect(tx?.date).toBe("2026-12-15");
  });

  it("forma de pagamento, categoria sugerida, parcela e pendente", () => {
    const tx = toProviderTransaction({
      id: "t",
      date: "2026-12-10",
      description: "  LOJA   XYZ  ",
      type: "DEBIT",
      amount: 100,
      status: "PENDING",
      category: "Electronics",
      operationType: "PIX",
      creditCardMetadata: { installmentNumber: 2, totalInstallments: 10 },
    });
    expect(tx).toMatchObject({
      description: "LOJA XYZ",
      pending: true,
      paymentMethod: "PIX",
      categoryHint: "Electronics",
      installment: { number: 2, total: 10 },
    });
    const semParcela = toProviderTransaction({
      id: "u",
      date: "2026-12-10",
      descriptionRaw: "TEXTO DO BANCO",
      type: "DEBIT",
      amount: 1,
      creditCardMetadata: { installmentNumber: 1, totalInstallments: 1 },
      paymentData: { paymentMethod: "BOLETO" },
    });
    expect(semParcela).toMatchObject({ description: "TEXTO DO BANCO", installment: null, paymentMethod: "BOLETO", pending: false });
  });
});
