// Gerador de PDF mínimo, sem dependências: páginas A4 com texto, retângulos, linhas e bolinhas.
// Usa só as fontes que todo leitor de PDF já tem (Helvetica e Helvetica-Bold), com a
// codificação WinAnsi, que cobre todos os acentos do português. Nada é embutido nem
// comprimido: o arquivo sai pequeno e fácil de conferir nos testes.
//
// Coordenadas: em pontos (1/72 de polegada), medidas a partir do canto de CIMA à esquerda,
// como numa tela. A conversão para o sistema do PDF (que começa embaixo) é feita aqui.

import { HELVETICA_BOLD_WIDTHS, HELVETICA_WIDTHS } from "./larguras";

export type PdfFont = "regular" | "bold";
/** Cor em "#rrggbb". */
export type PdfColor = string;

export const A4 = { width: 595.28, height: 841.89 } as const;

/** Letras fora do Latin-1 que a WinAnsi tem em outra posição (aspas curvas, travessão, reticências...). */
const WIN_ANSI_EXTRA: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87,
  0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91,
  0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98,
  0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
  0x2212: 0x2d, // sinal de menos -> hífen
};

/** Espaços especiais (o "R$ 10,00" do Intl usa espaço que não quebra). */
const NO_BREAK_SPACES = new Set([0x00a0, 0x202f, 0x2007]);

/** Converte o texto para códigos WinAnsi (um byte por letra). Letra que não existe vira "?". */
export function toWinAnsi(text: string): number[] {
  const codes: number[] = [];
  for (const char of text.normalize("NFC")) {
    const point = char.codePointAt(0)!;
    if (NO_BREAK_SPACES.has(point)) codes.push(0xa0);
    else if ((point >= 0x20 && point <= 0x7e) || (point >= 0xa1 && point <= 0xff)) codes.push(point);
    else if (WIN_ANSI_EXTRA[point] !== undefined) codes.push(WIN_ANSI_EXTRA[point]);
    else if (/\s/u.test(char)) codes.push(0x20);
    else codes.push(0x3f);
  }
  return codes;
}

/** Texto do PDF entre parênteses, só com caracteres ASCII (o resto vai como \ooo octal). */
export function pdfString(text: string): string {
  let out = "(";
  for (const code of toWinAnsi(text)) {
    if (code === 0x28 || code === 0x29 || code === 0x5c) out += `\\${String.fromCharCode(code)}`;
    else if (code < 0x20 || code > 0x7e) out += `\\${code.toString(8).padStart(3, "0")}`;
    else out += String.fromCharCode(code);
  }
  return `${out})`;
}

/** Largura do texto em pontos. */
export function textWidth(text: string, size: number, font: PdfFont = "regular"): number {
  const widths = font === "bold" ? HELVETICA_BOLD_WIDTHS : HELVETICA_WIDTHS;
  let total = 0;
  for (const code of toWinAnsi(text)) total += widths[code - 32] ?? 0;
  return (total * size) / 1000;
}

/**
 * Quebra o texto em linhas que cabem em `maxWidth`. Só quebra nos espaços comuns
 * (nunca entre "R$" e o valor) e respeita quebras de linha do próprio texto.
 * Uma palavra maior que a linha inteira é cortada onde couber.
 */
export function wrapText(text: string, maxWidth: number, size: number, font: PdfFont = "regular"): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ").filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (textWidth(candidate, size, font) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = word;
      while (textWidth(line, size, font) > maxWidth && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && textWidth(line.slice(0, cut), size, font) > maxWidth) cut -= 1;
        lines.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Número curto para o PDF: no máximo 2 casas, sem zeros sobrando. */
function num(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function rgb(color: PdfColor): string {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!match) throw new Error(`Cor inválida: ${color}`);
  return match
    .slice(1)
    .map((hex) => num(parseInt(hex, 16) / 255))
    .join(" ");
}

/** Constante para desenhar um quarto de círculo com uma curva de Bézier. */
const KAPPA = 0.5523;

/** Uma página: guarda os comandos de desenho na ordem em que são chamados. */
export class PdfPage {
  private readonly ops: string[] = [];

  constructor(
    readonly width: number = A4.width,
    readonly height: number = A4.height,
  ) {}

  /** Escreve uma linha de texto com a linha de base em `y` (medido a partir do topo). */
  text(text: string, x: number, y: number, options: { size: number; font?: PdfFont; color?: PdfColor }): void {
    const font = options.font === "bold" ? "F2" : "F1";
    const color = rgb(options.color ?? "#000000");
    this.ops.push(`BT /${font} ${num(options.size)} Tf ${color} rg ${num(x)} ${num(this.height - y)} Td ${pdfString(text)} Tj ET`);
  }

  /** Retângulo preenchido com o canto de cima à esquerda em (x, y). */
  rect(x: number, y: number, width: number, height: number, color: PdfColor): void {
    this.ops.push(`${rgb(color)} rg ${num(x)} ${num(this.height - y - height)} ${num(width)} ${num(height)} re f`);
  }

  /** Linha reta. */
  line(x1: number, y1: number, x2: number, y2: number, color: PdfColor, width = 0.75): void {
    this.ops.push(`${rgb(color)} RG ${num(width)} w ${num(x1)} ${num(this.height - y1)} m ${num(x2)} ${num(this.height - y2)} l S`);
  }

  /** Bolinha preenchida com centro em (cx, cy). */
  dot(cx: number, cy: number, radius: number, color: PdfColor): void {
    const x = cx;
    const y = this.height - cy;
    const r = radius;
    const k = r * KAPPA;
    this.ops.push(
      [
        `${rgb(color)} rg`,
        `${num(x + r)} ${num(y)} m`,
        `${num(x + r)} ${num(y + k)} ${num(x + k)} ${num(y + r)} ${num(x)} ${num(y + r)} c`,
        `${num(x - k)} ${num(y + r)} ${num(x - r)} ${num(y + k)} ${num(x - r)} ${num(y)} c`,
        `${num(x - r)} ${num(y - k)} ${num(x - k)} ${num(y - r)} ${num(x)} ${num(y - r)} c`,
        `${num(x + k)} ${num(y - r)} ${num(x + r)} ${num(y - k)} ${num(x + r)} ${num(y)} c`,
        "f",
      ].join(" "),
    );
  }

  /** Conteúdo da página (os comandos de desenho, um por linha). */
  content(): string {
    return this.ops.join("\n");
  }
}

/** Texto em UTF-16 (para o título do arquivo, que aparece na janela do leitor de PDF). */
function utf16Hex(text: string): string {
  let hex = "FEFF";
  for (let i = 0; i < text.length; i++) hex += text.charCodeAt(i).toString(16).padStart(4, "0").toUpperCase();
  return `<${hex}>`;
}

/** "D:20261217153000Z" */
function pdfDate(date: Date): string {
  return `D:${date.toISOString().replace(/[-:T]/g, "").slice(0, 14)}Z`;
}

/** Monta o arquivo PDF com as páginas. Devolve os bytes, prontos para enviar. */
export function buildPdf(pages: PdfPage[], meta: { title: string; createdAt?: Date }): Uint8Array {
  if (pages.length === 0) throw new Error("O PDF precisa de pelo menos uma página.");
  // Objetos: 1 catálogo, 2 lista de páginas, 3 e 4 fontes, 5 informações, depois página + conteúdo.
  const pageIds = pages.map((_, index) => 6 + index * 2);
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Title ${utf16Hex(meta.title)} /Producer (Para Onde Foi Meu Dinheiro) /CreationDate (${pdfDate(meta.createdAt ?? new Date())}) >>`,
  ];
  pages.forEach((page, index) => {
    const contentId = pageIds[index] + 1;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(page.width)} ${num(page.height)}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    const content = page.content();
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  });

  // Cabeçalho com um comentário de bytes altos: avisa os programas que o arquivo é binário.
  let file = "%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(file.length);
    file += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) file += `${String(offset).padStart(10, "0")} 00000 n \n`;
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;

  // Todo o texto acima é ASCII, fora o comentário do cabeçalho: latin1 dá um byte por letra.
  return new Uint8Array(Buffer.from(file, "latin1"));
}
