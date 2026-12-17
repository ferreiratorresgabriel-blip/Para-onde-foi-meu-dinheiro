import { describe, expect, it } from "vitest";
import { buildPdf, PdfPage, pdfString, textWidth, toWinAnsi, wrapText } from "./pdf";

const latin1 = (bytes: Uint8Array) => Buffer.from(bytes).toString("latin1");

describe("texto no PDF", () => {
  it("converte acentos do português para WinAnsi", () => {
    expect(toWinAnsi("ção")).toEqual([0xe7, 0xe3, 0x6f]);
    expect(toWinAnsi("É")).toEqual([0xc9]);
  });

  it("aspas curvas, travessão e reticências vão para a posição da WinAnsi", () => {
    expect(toWinAnsi("“–…”")).toEqual([0x93, 0x96, 0x85, 0x94]);
  });

  it("letra que a fonte não tem vira ?", () => {
    expect(toWinAnsi("ok 😀")).toEqual([0x6f, 0x6b, 0x20, 0x3f]);
  });

  it("escapa parênteses e barra e escreve acentos em octal", () => {
    expect(pdfString("a (b) \\ c")).toBe("(a \\(b\\) \\\\ c)");
    expect(pdfString("Relatório")).toBe("(Relat\\363rio)");
  });

  it("mede o texto com as larguras da Helvetica", () => {
    // "a" = 556, espaço = 278 (milésimos do tamanho da fonte)
    expect(textWidth("a a", 10)).toBeCloseTo(13.9);
    expect(textWidth("m", 10, "bold")).toBeCloseTo(8.89);
  });
});

describe("wrapText", () => {
  it("quebra nos espaços sem passar da largura", () => {
    const lines = wrapText("um texto comprido que precisa de várias linhas para caber", 80, 10);
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(textWidth(line, 10)).toBeLessThanOrEqual(80);
    expect(lines.join(" ")).toBe("um texto comprido que precisa de várias linhas para caber");
  });

  it("nunca separa R$ do valor (espaço que não quebra)", () => {
    const value = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(1234.56);
    const lines = wrapText(`Saiu ${value} no mês`, textWidth(value, 10) + 2, 10);
    expect(lines).toContain(value);
  });

  it("corta uma palavra maior que a linha", () => {
    const lines = wrapText("abcdefghijklmnopqrstuvwxyz", 40, 10);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join("")).toBe("abcdefghijklmnopqrstuvwxyz");
  });

  it("respeita quebras de linha do texto", () => {
    expect(wrapText("primeira\nsegunda", 500, 10)).toEqual(["primeira", "segunda"]);
  });
});

describe("buildPdf", () => {
  const first = new PdfPage();
  first.text("Olá (mundo)", 56, 80, { size: 12, font: "bold", color: "#1c1c1e" });
  first.rect(56, 100, 100, 10, "#257de0");
  first.dot(60, 130, 4, "#dc3c3d");
  const second = new PdfPage();
  second.line(56, 56, 500, 56, "#e5e5ea");
  const pdf = latin1(buildPdf([first, second], { title: "Relatório de novembro", createdAt: new Date("2026-12-01T11:00:00Z") }));

  it("tem cabeçalho, fim de arquivo e as duas páginas", () => {
    expect(pdf.startsWith("%PDF-1.4\n")).toBe(true);
    expect(pdf.endsWith("%%EOF\n")).toBe(true);
    expect(pdf).toContain("/Type /Pages /Kids [6 0 R 8 0 R] /Count 2");
    expect(pdf).toContain("/BaseFont /Helvetica /Encoding /WinAnsiEncoding");
    expect(pdf).toContain("/BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding");
  });

  it("a tabela xref aponta para o começo de cada objeto", () => {
    const startxref = Number(/startxref\n(\d+)\n%%EOF/.exec(pdf)![1]);
    expect(pdf.slice(startxref, startxref + 4)).toBe("xref");
    const [, count] = /^xref\n0 (\d+)\n/.exec(pdf.slice(startxref))!;
    const entries = pdf.slice(startxref).split("\n").slice(3, 2 + Number(count));
    expect(entries).toHaveLength(Number(count) - 1);
    entries.forEach((entry, index) => {
      expect(entry).toMatch(/^\d{10} 00000 n $/);
      const offset = Number(entry.slice(0, 10));
      expect(pdf.slice(offset, offset + `${index + 1} 0 obj`.length)).toBe(`${index + 1} 0 obj`);
    });
  });

  it("o tamanho de cada conteúdo bate com /Length", () => {
    const streams = [...pdf.matchAll(/<< \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)];
    expect(streams).toHaveLength(2);
    for (const [, length, content] of streams) expect(content.length).toBe(Number(length));
  });

  it("escreve o texto, a cor e a fonte pedidas", () => {
    expect(pdf).toContain("/F2 12 Tf 0.11 0.11 0.12 rg 56 761.89 Td (Ol\\341 \\(mundo\\)) Tj");
    expect(pdf).toContain("re f");
    expect(pdf).toContain(" c f");
  });

  it("guarda o título em UTF-16 e a data de criação", () => {
    // "Relatório" = R e l a t ó r i o
    expect(pdf).toContain("/Title <FEFF00520065006C0061007400F300720069006F");
    expect(pdf).toContain("/CreationDate (D:20261201110000Z)");
  });
});
