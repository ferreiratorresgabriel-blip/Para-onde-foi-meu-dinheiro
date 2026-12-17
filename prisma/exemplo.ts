// npm run db:exemplo — preenche o app com dados FICTÍCIOS para você explorar.
// Segurança: se encontrar qualquer dado seu de verdade (importado ou lançado), não apaga nada.
import { createPrismaClient } from "../src/lib/prisma";
import { ruleKey } from "../src/lib/categorizacao/normalizar";
import { dayOfMonth, todayISO } from "../src/lib/datas";
import { ensureBaseData } from "./dados-base";
import { generateDemoData } from "./exemplo-dados";

try {
  process.loadEnvFile();
} catch {
  // sem .env
}

async function main() {
  const db = createPrismaClient();
  try {
    await ensureBaseData(db);

    const realData = await db.transaction.count({ where: { source: { not: "SEED" } } });
    if (realData > 0) {
      throw new Error(
        `Encontrei ${realData} transações suas (importadas ou lançadas). Para não apagar seus dados, os exemplos não foram criados.`,
      );
    }

    const today = todayISO();
    const data = generateDemoData(today);
    const categories = await db.category.findMany();
    const categoryId = (slug: string | null) => {
      if (!slug) return null;
      const category = categories.find((c) => c.slug === slug);
      if (!category) throw new Error(`Categoria não encontrada: ${slug}`);
      return category.id;
    };

    await db.$transaction(async (tx) => {
      await tx.bill.deleteMany();
      await tx.transaction.deleteMany();
      await tx.account.deleteMany();

      const accountIds = new Map<string, number>();
      for (const account of data.accounts) {
        const { key, ...fields } = account;
        const created = await tx.account.create({ data: fields });
        accountIds.set(key, created.id);
      }

      await tx.transaction.createMany({
        data: data.transactions.map((t) => ({
          date: t.date,
          amountCents: t.amountCents,
          description: t.description,
          accountId: accountIds.get(t.account)!,
          paymentMethod: t.paymentMethod,
          categoryId: categoryId(t.category),
          isTransfer: t.isTransfer ?? false,
          installmentNumber: t.installmentNumber,
          installmentTotal: t.installmentTotal,
          // Na carteira tudo é lançado à mão pelo "+": a categoria fica travada, como num lançamento real.
          categoryLocked: t.account === "carteira",
          source: "SEED" as const,
        })),
      });

      for (const b of data.bills) {
        // Conta paga fica ligada ao pagamento no extrato (assim ele não conta como gasto do dia a dia).
        const payment =
          b.paidDate && b.paymentDescription
            ? await tx.transaction.findFirst({
                where: { date: b.paidDate, amountCents: -b.amountCents, description: b.paymentDescription },
                select: { id: true },
              })
            : null;
        await tx.bill.create({
          data: {
            name: b.name,
            amountCents: b.amountCents,
            dueDate: b.dueDate,
            kind: b.kind,
            recurring: b.recurring,
            paidDate: b.paidDate,
            paidTransactionId: payment?.id ?? null,
            categoryId: categoryId(b.category),
            dueDay: b.recurring ? dayOfMonth(b.dueDate) : null,
            matchKey: b.matchDescription ? ruleKey(b.matchDescription) || null : null,
          },
        });
      }
    });

    console.log(
      `Exemplo pronto: ${data.accounts.length} contas, ${data.transactions.length} transações e ${data.bills.length} contas a pagar (até ${today}).`,
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
