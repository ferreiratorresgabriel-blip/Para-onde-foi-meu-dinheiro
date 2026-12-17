"use client";

import { useState } from "react";
import Link from "next/link";
import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import { formatBRL, formatPercent } from "@/lib/dinheiro";

export type DonutSlice = {
  key: string;
  name: string;
  cents: number;
  /** Cor do semáforo da categoria (o texto do semáforo está na lista logo abaixo). */
  color: string;
  /** Página com as movimentações da fatia (a fatia "Outras" não tem). */
  href?: string;
};

/**
 * Rosca dos gastos. Cada fatia tem a cor do semáforo da categoria e é separada das
 * vizinhas por um espaço branco. Tocar numa fatia mostra o nome e o valor no meio,
 * com o atalho para as movimentações. A lista embaixo traz os mesmos dados em texto.
 */
export function CategoryDonut({ slices, totalCents, totalLabel }: { slices: DonutSlice[]; totalCents: number; totalLabel: string }) {
  const [active, setActive] = useState<number | null>(null);
  const selected = active === null ? null : slices[active];

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[16rem]">
      <div aria-hidden className="size-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart accessibilityLayer={false}>
            <Pie
              data={slices}
              dataKey="cents"
              nameKey="name"
              innerRadius="70%"
              outerRadius="100%"
              startAngle={90}
              endAngle={-270}
              stroke="var(--color-papel)"
              strokeWidth={2}
              isAnimationActive={false}
              onClick={(_, index) => setActive((current) => (current === index ? null : index))}
            >
              {slices.map((slice, index) => (
                <Cell
                  key={slice.key}
                  fill={slice.color}
                  fillOpacity={active === null || active === index ? 1 : 0.3}
                  className="cursor-pointer outline-none"
                />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-12 text-center">
        {selected ? (
          <>
            <span className="text-base font-bold leading-tight">{selected.name}</span>
            <span className="tabular mt-1 text-2xl font-extrabold tracking-tight">{formatBRL(selected.cents)}</span>
            <span className="text-sm text-texto-2">{formatPercent(totalCents > 0 ? selected.cents / totalCents : 0)} do total</span>
            {selected.href && (
              <Link href={selected.href} className="pointer-events-auto mt-2 rounded-full bg-grafite px-3 py-1.5 text-sm font-bold text-white">
                Ver movimentações
              </Link>
            )}
          </>
        ) : (
          <>
            <span className="text-base font-semibold text-texto-2">{totalLabel}</span>
            <span className="tabular text-[1.75rem] font-extrabold leading-tight tracking-tight">{formatBRL(totalCents)}</span>
            <span className="mt-1 text-sm text-texto-2">Toque numa fatia</span>
          </>
        )}
      </div>
    </div>
  );
}
