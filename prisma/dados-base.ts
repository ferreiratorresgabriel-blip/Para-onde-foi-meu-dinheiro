// Dados que o app precisa para funcionar (não são exemplos): categorias e configurações.
import type { PrismaClient } from "../src/generated/prisma/client";
import type { CategoryKind } from "../src/generated/prisma/enums";

export type DefaultCategory = { slug: string; name: string; kind: CategoryKind; icon: string };

export const DEFAULT_CATEGORIES: DefaultCategory[] = [
  // Gastos
  { slug: "moradia", name: "Moradia", kind: "EXPENSE", icon: "house" },
  { slug: "mercado", name: "Mercado", kind: "EXPENSE", icon: "shopping-cart" },
  { slug: "alimentacao-fora", name: "Alimentação fora", kind: "EXPENSE", icon: "utensils" },
  { slug: "transporte", name: "Transporte", kind: "EXPENSE", icon: "car" },
  { slug: "saude", name: "Saúde", kind: "EXPENSE", icon: "heart" },
  { slug: "educacao", name: "Educação", kind: "EXPENSE", icon: "graduation" },
  { slug: "lazer", name: "Lazer", kind: "EXPENSE", icon: "popcorn" },
  { slug: "assinaturas", name: "Assinaturas", kind: "EXPENSE", icon: "repeat" },
  { slug: "compras", name: "Compras", kind: "EXPENSE", icon: "bag" },
  { slug: "dividas-juros", name: "Dívidas e juros", kind: "EXPENSE", icon: "percent" },
  { slug: "pix-terceiros", name: "Pix para terceiros", kind: "EXPENSE", icon: "send" },
  { slug: "saques", name: "Saques", kind: "EXPENSE", icon: "banknote" },
  { slug: "outros", name: "Outros", kind: "EXPENSE", icon: "shapes" },
  // Ganhos (origem das entradas)
  { slug: "salario", name: "Salário", kind: "INCOME", icon: "briefcase" },
  { slug: "pix-recebido", name: "Pix recebido", kind: "INCOME", icon: "arrow-down-left" },
  { slug: "transferencia-recebida", name: "Transferência recebida", kind: "INCOME", icon: "arrow-left-right" },
  { slug: "rendimentos", name: "Rendimentos", kind: "INCOME", icon: "trending-up" },
  { slug: "outros-ganhos", name: "Outros ganhos", kind: "INCOME", icon: "sparkles" },
];

/** Cria ou atualiza categorias e configurações. Pode rodar quantas vezes quiser. */
export async function ensureBaseData(db: PrismaClient): Promise<void> {
  for (const [index, category] of DEFAULT_CATEGORIES.entries()) {
    await db.category.upsert({
      where: { slug: category.slug },
      update: { name: category.name, kind: category.kind, icon: category.icon, sortOrder: index },
      create: { ...category, sortOrder: index },
    });
  }
  await db.setting.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
}
