// O relatório do mês em PDF (A4), com o mesmo conteúdo da tela, em ordem de leitura:
// resumo, para onde mais foi, comparação, semáforo, contas, por que não sobrou dinheiro
// e, no fim, a tabela com todas as categorias.

import type { TrafficLight } from "@/lib/cores";
import { formatLongDate, monthName, type ISODate } from "@/lib/datas";
import { formatBRL, formatShare } from "@/lib/dinheiro";
import { categoryLightPhrase, comparisonPhrase, LIGHT_SHORT, monthLightPhrase } from "@/lib/frases";
import { A4, buildPdf, PdfPage, textWidth, wrapText, type PdfColor, type PdfFont } from "@/lib/pdf/pdf";
import { capitalize } from "@/lib/texto";
import {
  billPhrase,
  billsSentence,
  comparisonSentence,
  lightGroups,
  lightsSentence,
  perHundredPhrase,
  savingsLabel,
  topPhrase,
  type MonthlyReport,
  type ReportBillStatus,
} from "./relatorio";

// As mesmas cores de src/app/globals.css. Cor nunca vem sozinha: sempre há texto ao lado.
const INK = "#1c1c1e";
const MUTED = "#636366";
const LINE = "#e5e5ea";
const INCOME = "#257de0";
const LIGHT_COLOR: Record<TrafficLight, PdfColor> = {
  verde: "#0aac23",
  amarelo: "#fbb315",
  vermelho: "#dc3c3d",
  aprendendo: "#a1a1aa",
};
const BILL_COLOR: Record<ReportBillStatus, PdfColor> = { "em-dia": INCOME, "com-atraso": "#6a4ce2", "em-aberto": "#6a4ce2" };

const LEFT = 56;
const RIGHT = A4.width - 56;
const WIDTH = RIGHT - LEFT;
const TOP = 56;
const BOTTOM = A4.height - 72;

type TextOptions = { size?: number; font?: PdfFont; color?: PdfColor; indent?: number; leading?: number };

/** Escreve de cima para baixo e abre uma página nova quando o espaço acaba. */
class Flow {
  readonly pages: PdfPage[] = [];
  private page!: PdfPage;
  y = 0;

  constructor() {
    this.addPage();
  }

  private addPage(): void {
    this.page = new PdfPage();
    this.pages.push(this.page);
    this.y = TOP;
  }

  /** Garante `height` pontos livres; senão, continua na próxima página. */
  need(height: number): void {
    if (this.y + height > BOTTOM) this.addPage();
  }

  space(points: number): void {
    this.y += points;
  }

  /** Linha de base para um texto centralizado numa linha de altura `lineHeight`. */
  private baseline(lineHeight: number, size: number): number {
    return this.y + lineHeight / 2 + size * 0.36;
  }

  paragraph(text: string, options: TextOptions = {}): void {
    const { size = 11, font = "regular", color = INK, indent = 0, leading = 1.45 } = options;
    const lineHeight = size * leading;
    for (const line of wrapText(text, WIDTH - indent, size, font)) {
      this.need(lineHeight);
      this.page.text(line, LEFT + indent, this.baseline(lineHeight, size), { size, font, color });
      this.y += lineHeight;
    }
  }

  /** Título de seção. Só começa se couber junto com `keepWith` pontos do conteúdo que vem depois. */
  heading(text: string, keepWith = 60): void {
    this.need(Math.min(keepWith + 50, BOTTOM - TOP));
    this.space(22);
    this.paragraph(text, { size: 15, font: "bold", leading: 1.3 });
    this.space(4);
  }

  /** Rótulo à esquerda e valor alinhado à direita, com uma bolinha de cor opcional. */
  row(label: string, value: string, options: { dot?: PdfColor; font?: PdfFont; size?: number; color?: PdfColor } = {}): void {
    const { size = 11, font = "regular", color = INK } = options;
    const lineHeight = size * 1.6;
    const valueWidth = textWidth(value, size, font);
    const indent = options.dot ? 16 : 0;
    const lines = wrapText(label, WIDTH - indent - valueWidth - 16, size, font);
    this.need(lineHeight * lines.length);
    if (options.dot) this.page.dot(LEFT + 4.5, this.y + lineHeight / 2, 4.5, options.dot);
    lines.forEach((line, index) => {
      const baseline = this.baseline(lineHeight, size);
      this.page.text(line, LEFT + indent, baseline, { size, font, color });
      if (index === 0) this.page.text(value, RIGHT - valueWidth, baseline, { size, font, color });
      this.y += lineHeight;
    });
  }

  /** Parágrafo com uma bolinha de cor na frente (a cor sempre acompanha o texto). */
  dotted(text: string, dot: PdfColor, options: TextOptions = {}): void {
    const size = options.size ?? 11;
    const lineHeight = size * (options.leading ?? 1.45);
    this.need(lineHeight);
    this.page.dot(LEFT + 4.5, this.y + lineHeight / 2, 4.5, dot);
    this.paragraph(text, { ...options, indent: 16 });
  }

  rule(): void {
    this.page.line(LEFT, this.y, RIGHT, this.y, LINE);
  }

  /**
   * Tabela simples: a primeira coluna à esquerda, as outras alinhadas à direita em `stops`.
   * Se couber numa página, não é dividida; se for maior, o cabeçalho se repete na página nova.
   */
  table(header: string[], rows: { cells: string[]; dot?: PdfColor; bold?: boolean }[], stops: number[]): void {
    const size = 10;
    const lineHeight = 20;
    this.need(Math.min(lineHeight * (rows.length + 1), BOTTOM - TOP));
    const draw = (cells: string[], options: { font: PdfFont; color: PdfColor; dot?: PdfColor }) => {
      const baseline = this.baseline(lineHeight, size);
      const indent = options.dot ? 14 : 0;
      if (options.dot) this.page.dot(LEFT + 4, this.y + lineHeight / 2, 4, options.dot);
      const first = wrapText(cells[0], stops[0] - LEFT - indent - 90, size, options.font)[0] ?? "";
      this.page.text(first, LEFT + indent, baseline, { size, font: options.font, color: options.color });
      cells.slice(1).forEach((cell, index) => {
        const right = stops[index];
        this.page.text(cell, right - textWidth(cell, size, options.font), baseline, { size, font: options.font, color: options.color });
      });
      this.y += lineHeight;
      this.page.line(LEFT, this.y, RIGHT, this.y, LINE, 0.5);
    };
    const drawHeader = () => draw(header, { font: "bold", color: MUTED });
    drawHeader();
    for (const row of rows) {
      if (this.y + lineHeight > BOTTOM) {
        this.addPage();
        drawHeader();
      }
      draw(row.cells, { font: row.bold ? "bold" : "regular", color: INK, dot: row.dot });
    }
  }

  /** Rodapé de todas as páginas, depois de saber quantas são. */
  footer(title: string): void {
    this.pages.forEach((page, index) => {
      const y = A4.height - 40;
      page.line(LEFT, y - 14, RIGHT, y - 14, LINE, 0.5);
      page.text(title, LEFT, y, { size: 9, color: MUTED });
      const label = `Página ${index + 1} de ${this.pages.length}`;
      page.text(label, RIGHT - textWidth(label, 9), y, { size: 9, color: MUTED });
    });
  }
}

/** "Sobrou R$ 120,00" / "Faltou R$ 306,58" */
function balanceCell(cents: number): string {
  return `${cents >= 0 ? "Sobrou" : "Faltou"} ${formatBRL(Math.abs(cents))}`;
}

/** Gera o PDF do relatório. `generatedOn` é o dia em que o arquivo foi feito. */
export function reportToPdf(report: MonthlyReport, generatedOn: ISODate, now: Date = new Date()): Uint8Array {
  const title = `Relatório de ${monthName(report.month, true)}`;
  const previousName = monthName(report.previousMonth);
  const flow = new Flow();

  flow.paragraph("Para Onde Foi Meu Dinheiro", { size: 10, font: "bold", color: MUTED });
  flow.space(2);
  flow.paragraph(title, { size: 24, font: "bold", leading: 1.25 });
  flow.paragraph(`Feito em ${formatLongDate(generatedOn)}.`, { size: 10, color: MUTED });
  if (report.partialSince) {
    flow.paragraph(`Os dados começam em ${formatLongDate(report.partialSince)}: este relatório não tem o mês inteiro.`, {
      size: 10,
      color: MUTED,
    });
  }

  // Resumo
  flow.heading("Em resumo");
  flow.row("Entrou", formatBRL(report.incomeCents), { dot: INCOME });
  flow.row("Saiu", formatBRL(report.expenseCents), { dot: LIGHT_COLOR[report.light] });
  flow.row(report.balanceCents >= 0 ? "Sobrou" : "Faltou", formatBRL(Math.abs(report.balanceCents)), { font: "bold" });
  flow.space(4);
  flow.dotted(monthLightPhrase(report.light, report.expenseCents, report.expectedExpenseCents, true), LIGHT_COLOR[report.light]);
  const perHundred = perHundredPhrase(report.incomeCents, report.expenseCents);
  if (perHundred) flow.paragraph(perHundred);

  // Para onde mais foi
  flow.heading("Para onde mais foi");
  flow.paragraph(topPhrase(report.top));
  flow.space(4);
  report.top.forEach((line, index) => {
    flow.row(`${index + 1}. ${line.name}`, formatBRL(line.totalCents), { font: "bold" });
    const details = [
      `${capitalize(formatShare(line.share))} do total.`,
      `${categoryLightPhrase(line.light, line.totalCents, line.expectedCents)}.`,
      line.previousCents !== null ? `${capitalize(comparisonPhrase(line.totalCents, line.previousCents, previousName))}.` : null,
    ].filter(Boolean);
    flow.dotted(details.join(" "), LIGHT_COLOR[line.light], { size: 10, color: MUTED });
    flow.space(4);
  });
  if (report.uncategorizedCents > 0) {
    flow.paragraph(`Mais ${formatBRL(report.uncategorizedCents)} sem categoria.`, { size: 10, color: MUTED });
  }

  // Comparação
  const comparison = report.comparison;
  flow.heading(comparison ? `Comparado com ${previousName}` : "Comparação com o mês anterior");
  if (!comparison) {
    flow.paragraph(`Ainda não tenho ${previousName} completo para comparar.`);
  } else {
    flow.paragraph(comparisonSentence(comparison));
    flow.space(6);
    const columns = [RIGHT - 110, RIGHT];
    flow.table(
      ["", capitalize(monthName(report.month)), capitalize(previousName)],
      [
        { cells: ["Entrou", formatBRL(comparison.income.currentCents), formatBRL(comparison.income.previousCents)] },
        { cells: ["Saiu", formatBRL(comparison.expense.currentCents), formatBRL(comparison.expense.previousCents)] },
        { cells: ["No fim do mês", balanceCell(comparison.balance.currentCents), balanceCell(comparison.balance.previousCents)] },
      ],
      columns,
    );
    flow.space(6);
    if (comparison.rise) flow.paragraph(`O que mais subiu: ${comparison.rise.name}, ${formatBRL(comparison.rise.diffCents)} a mais.`);
    if (comparison.drop) flow.paragraph(`O que mais caiu: ${comparison.drop.name}, ${formatBRL(-comparison.drop.diffCents)} a menos.`);
  }

  // Semáforo
  flow.heading("Semáforo das categorias");
  flow.paragraph(lightsSentence(report.categories, report.learning));
  if (!report.learning) {
    flow.space(4);
    for (const group of lightGroups(report.categories)) {
      if (group.items.length === 0) continue;
      flow.dotted(`${LIGHT_SHORT[group.light]}: ${group.items.map((line) => line.name).join(", ")}.`, LIGHT_COLOR[group.light]);
    }
    if (lightGroups(report.categories)[0].items.length > 0) {
      flow.space(2);
      flow.paragraph("Comece pelas vermelhas: é onde cortar faz mais diferença.", { size: 10, color: MUTED });
    }
  }

  // Contas
  flow.heading("Contas do mês");
  flow.paragraph(billsSentence(report.bills, report.month));
  if (report.bills.length > 0) {
    flow.space(6);
    for (const bill of report.bills) {
      flow.row(bill.name, formatBRL(bill.amountCents), { dot: BILL_COLOR[bill.status] });
      flow.paragraph(billPhrase(bill), { size: 10, color: MUTED, indent: 16 });
    }
  }

  // Por que não sobrou dinheiro
  const advice = report.advice;
  flow.heading(advice.title);
  flow.paragraph(advice.lead);
  for (const driver of advice.drivers) flow.paragraph(driver, { color: MUTED });
  if (advice.suggestions.length > 0) {
    flow.space(8);
    flow.paragraph("Onde dá para cortar", { size: 12, font: "bold" });
    flow.space(2);
    advice.suggestions.forEach((suggestion, index) => {
      flow.row(`${index + 1}. ${suggestion.title}`, savingsLabel(suggestion.savingsCents), { font: "bold" });
      flow.paragraph(suggestion.text, { size: 10, color: MUTED, indent: 14 });
      flow.space(4);
    });
  }
  if (advice.closing) flow.paragraph(advice.closing, { font: "bold" });

  // Todas as categorias (o título vai junto com a tabela)
  const tableHeight = 20 * (report.categories.length + 3);
  flow.heading("Todos os gastos por categoria", tableHeight);
  const categoryRows = report.categories.map((line) => ({
    cells: [line.name, formatBRL(line.totalCents), formatShare(line.share, true), LIGHT_SHORT[line.light]],
    dot: LIGHT_COLOR[line.light],
  }));
  if (report.uncategorizedCents > 0) {
    const share = report.expenseCents > 0 ? report.uncategorizedCents / report.expenseCents : 0;
    categoryRows.push({ cells: ["Sem categoria", formatBRL(report.uncategorizedCents), formatShare(share, true), "Falta organizar"], dot: LIGHT_COLOR.aprendendo });
  }
  // Valor e % alinhados à direita; o semáforo, em texto, no fim da linha.
  flow.table(
    ["Categoria", "Valor", "%", "Semáforo"],
    [...categoryRows, { cells: ["Total", formatBRL(report.expenseCents), "100%", ""], bold: true }],
    [LEFT + 290, LEFT + 330, RIGHT],
  );

  flow.footer(title);
  return buildPdf(flow.pages, { title, createdAt: now });
}
