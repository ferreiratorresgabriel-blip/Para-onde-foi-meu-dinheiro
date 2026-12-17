"use client";

import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, XAxis } from "recharts";
import { formatCompactBRL } from "@/lib/dinheiro";

export type MonthBar = { month: string; label: string; cents: number; partial: boolean };

/**
 * Colunas mês a mês numa cor só (azul para ganhos). O mês em andamento fica mais claro,
 * e cada coluna leva o valor no topo, então nada depende de passar o dedo.
 */
export function MonthBars({ data, color, description }: { data: MonthBar[]; color: string; description: string }) {
  return (
    <figure className="h-56 w-full" aria-label={description} role="img">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 28, right: 4, left: 4, bottom: 0 }} accessibilityLayer={false}>
          <XAxis
            dataKey="label"
            axisLine={{ stroke: "var(--color-linha)" }}
            tickLine={false}
            tick={{ fill: "var(--color-texto-2)", fontSize: 14, fontWeight: 600 }}
            interval={0}
          />
          <Bar dataKey="cents" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {data.map((bar) => (
              <Cell key={bar.month} fill={color} fillOpacity={bar.partial ? 0.4 : 1} />
            ))}
            <LabelList
              dataKey="cents"
              // Texto simples numa linha só, sem "R$" para seis colunas caberem num celular de 360px
              // (a frase acima do gráfico já fala em reais).
              content={({ x, y, width, value }) =>
                typeof value === "number" && value > 0 ? (
                  <text
                    x={Number(x) + Number(width) / 2}
                    y={Number(y) - 8}
                    textAnchor="middle"
                    fill="var(--color-grafite)"
                    fontSize={12}
                    fontWeight={700}
                  >
                    {formatCompactBRL(value, false)}
                  </text>
                ) : null
              }
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}
