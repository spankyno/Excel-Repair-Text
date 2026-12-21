import { describe, expect, it } from 'vitest';
import { decodeText, detectDelimiter, parseDelimited } from '../src/lib/delimited';

function utf16le(text: string, bom: boolean): ArrayBuffer {
  const bytes: number[] = bom ? [0xff, 0xfe] : [];
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    bytes.push(code & 0xff, code >> 8);
  }
  return new Uint8Array(bytes).buffer as ArrayBuffer;
}

describe('decodeText', () => {
  const sample = 'Código\tImporte\r\n00123\t1.234,56\r\n';

  it('UTF-16 LE con BOM (el .xls defectuoso típico)', () => {
    const { text, encoding } = decodeText(utf16le(sample, true));
    expect(text).toBe(sample);
    expect(encoding).toContain('UTF-16');
  });

  it('UTF-16 LE sin BOM se detecta por los ceros alternos', () => {
    const { text, encoding } = decodeText(utf16le(sample, false));
    expect(text).toBe(sample);
    expect(encoding).toContain('sin BOM');
  });

  it('UTF-8 con y sin BOM', () => {
    const plain = new TextEncoder().encode('Año;Importe\n2026;1,5');
    expect(decodeText(plain.buffer as ArrayBuffer).text).toContain('Año');
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...plain]);
    const decoded = decodeText(withBom.buffer as ArrayBuffer);
    expect(decoded.text.startsWith('Año')).toBe(true);
    expect(decoded.encoding).toContain('BOM');
  });

  it('Windows-1252 (ANSI) cuando no es UTF-8 válido', () => {
    // «Año» en Windows-1252: ñ = 0xF1, inválido como UTF-8 suelto.
    const bytes = new Uint8Array([0x41, 0xf1, 0x6f, 0x3b, 0x31]);
    const { text, encoding } = decodeText(bytes.buffer as ArrayBuffer);
    expect(text).toBe('Año;1');
    expect(encoding).toContain('1252');
  });
});

describe('detectDelimiter y parseDelimited', () => {
  it('detecta tabulador, punto y coma y coma', () => {
    expect(detectDelimiter('a\tb\tc\n1\t2\t3')).toBe('\t');
    expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';');
    expect(detectDelimiter('a,b,c\n1,2,3')).toBe(',');
  });

  it('informe tabulado tipo SAP: la coma decimal no es el separador', () => {
    // Tabuladores de maquetación irregulares e importes con coma decimal en
    // cada fila: la coma parece más consistente, pero partir por ella
    // trocea cada importe (107.810,02 -> 107.810 | 02).
    const informe = [
      'Empresa de ejemplo\t\tBalance\t\tHora 15:17',
      '\tSoc.\tCuenta\tTexto\t\t\tPeriodo\t\tComparación\t\tDesviación',
      '\t\t7690\t\t6010000000\t\tCompras\t\t\t     107.810,02\t\t     107.779,07\t\t          30,95',
      '\t\t7690\t\t6020000000\t\tOtros aprovisionamientos\t\t\t     210.011,77\t\t     184.722,49\t\t      25.289,28\t\t  13,7',
      '\t\t7690\t\t6110000000\t\tVariación existencias\t\t\t      10.653,37\t\t-378,38\t\t      11.031,75\t\t2915,5',
    ].join('\r\n');
    expect(detectDelimiter(informe)).toBe('\t');
    const rows = parseDelimited(informe, '\t');
    expect(rows[2]).toContain('     107.810,02');
  });

  it('CSV español con punto y coma y coma decimal', () => {
    expect(detectDelimiter('Cliente;Importe\nAna;1.234,56\nLuis;98,40')).toBe(';');
  });

  it('comillas con separador y salto dentro de la celda', () => {
    const rows = parseDelimited('nombre;nota\n"Ana; la grande";"línea 1\nlínea 2"\nLuis;ok', ';');
    expect(rows).toEqual([
      ['nombre', 'nota'],
      ['Ana; la grande', 'línea 1\nlínea 2'],
      ['Luis', 'ok'],
    ]);
  });

  it('comillas escapadas y filas vacías finales fuera', () => {
    const rows = parseDelimited('a;b\n"dijo ""hola""";2\n\n', ';');
    expect(rows).toEqual([
      ['a', 'b'],
      ['dijo "hola"', '2'],
    ]);
  });
});
