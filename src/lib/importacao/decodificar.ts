// Transforma os bytes do arquivo em texto, descobrindo a codificação.
// Bancos brasileiros ainda exportam muito em Windows-1252 (o "ANSI" do Windows).
import { StatementError } from "./tipos";

/** Arquivos que não são texto: avisa o que fazer em vez de mostrar lixo. */
export function rejectBinary(bytes: Uint8Array): void {
  const starts = (...signature: number[]) => signature.every((byte, i) => bytes[i] === byte);
  if (starts(0x25, 0x50, 0x44, 0x46)) {
    throw new StatementError("Este arquivo é um PDF. No app ou site do banco, exporte o extrato em OFX ou CSV.");
  }
  if (starts(0x50, 0x4b, 0x03, 0x04) || starts(0xd0, 0xcf, 0x11, 0xe0)) {
    throw new StatementError(
      "Este arquivo é uma planilha do Excel. Exporte o extrato em OFX ou CSV, ou salve a planilha como CSV.",
    );
  }
}

function looksLikeUtf16(bytes: Uint8Array): "utf-16le" | "utf-16be" | null {
  const sample = Math.min(bytes.length, 400);
  let evenZeros = 0;
  let oddZeros = 0;
  for (let i = 0; i < sample; i++) {
    if (bytes[i] !== 0) continue;
    if (i % 2 === 0) evenZeros++;
    else oddZeros++;
  }
  if (oddZeros > sample / 4 && evenZeros < sample / 20) return "utf-16le";
  if (evenZeros > sample / 4 && oddZeros < sample / 20) return "utf-16be";
  return null;
}

export function decodeBytes(bytes: Uint8Array): string {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder("utf-8").decode(bytes.subarray(3));
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));

  const utf16 = looksLikeUtf16(bytes);
  if (utf16) return new TextDecoder(utf16).decode(bytes);

  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Não é UTF-8 válido: é o padrão antigo do Windows (acentos de um byte só).
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
