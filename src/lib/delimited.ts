export interface DecodedText {
  text: string;
  encoding: string;
}

/**
 * Decodifica los bytes de un archivo de texto: UTF-8/UTF-16 con o sin BOM
 * (el .xls defectuoso típico de las administraciones es texto tabulado en
 * UTF-16) y, si no es UTF-8 válido, Windows-1252 (el «ANSI» de Excel).
 */
export function decodeText(buffer: ArrayBuffer): DecodedText {
  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { text: new TextDecoder('utf-8').decode(bytes.subarray(3)), encoding: 'UTF-8 con BOM' };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { text: new TextDecoder('utf-16le').decode(bytes.subarray(2)), encoding: 'UTF-16 LE con BOM' };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { text: new TextDecoder('utf-16be').decode(bytes.subarray(2)), encoding: 'UTF-16 BE con BOM' };
  }
  // UTF-16 sin BOM: la mitad de los bytes son cero, en posiciones alternas.
  const sample = bytes.subarray(0, Math.min(bytes.length, 4096));
  if (sample.length >= 8) {
    let zerosEven = 0;
    let zerosOdd = 0;
    for (let i = 0; i < sample.length; i++) {
      if (sample[i] === 0) {
        if (i % 2 === 0) zerosEven++;
        else zerosOdd++;
      }
    }
    const pairs = sample.length / 2;
    if (zerosOdd / pairs > 0.3 && zerosEven / pairs < 0.05) {
      return { text: new TextDecoder('utf-16le').decode(bytes), encoding: 'UTF-16 LE sin BOM' };
    }
    if (zerosEven / pairs > 0.3 && zerosOdd / pairs < 0.05) {
      return { text: new TextDecoder('utf-16be').decode(bytes), encoding: 'UTF-16 BE sin BOM' };
    }
  }
  try {
    return {
      text: new TextDecoder('utf-8', { fatal: true }).decode(bytes),
      encoding: 'UTF-8',
    };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'Windows-1252 (ANSI)' };
  }
}

const DELIMITERS = ['\t', ';', ',', '|'] as const;

export function delimiterName(delimiter: string): string {
  return { '\t': 'tabulador', ';': 'punto y coma', ',': 'coma', '|': 'barra vertical' }[delimiter] ?? delimiter;
}

/**
 * Elige el separador de columnas. Ojo con los informes tabulados tipo SAP:
 * los importes llevan coma decimal en casi todas las filas y los tabuladores
 * de maquetación varían por fila, así que la coma parece «más consistente»
 * que el tabulador. Pero una coma entre dos dígitos es un decimal, no un
 * separador: partir por ella trocea cada importe (107.810,02 -> 107.810 | 02).
 */
export function detectDelimiter(text: string): string {
  const lines = text.split(/\r\n|\r|\n/).filter((l) => l.trim() !== '').slice(0, 200);
  let best = ';';
  let bestScore = -Infinity;
  for (const delimiter of DELIMITERS) {
    const stats = lines.map((line) => countOutsideQuotes(line, delimiter));
    const counts = stats.map((s) => s.count);
    const withDelimiter = counts.filter((c) => c > 0);
    if (withDelimiter.length === 0) continue;
    const mode = mostCommon(withDelimiter);
    const consistent = withDelimiter.filter((c) => c === mode).length;
    const total = counts.reduce((sum, c) => sum + c, 0);
    const betweenDigits = stats.reduce((sum, s) => sum + s.betweenDigits, 0);
    const decimalRatio = total > 0 ? betweenDigits / total : 0;

    let score =
      consistent * 10 +
      mode * 2 +
      (withDelimiter.length / Math.max(lines.length, 1)) * 20;
    // Separador que casi siempre va entre dígitos: es el decimal, no columnas.
    if (decimalRatio > 0.5) score -= 1000;
    else score -= decimalRatio * 40;
    // Tabulador presente en buena parte de las filas: firma del .xls
    // defectuoso y de los informes tabulados, aunque varíe por fila.
    if (delimiter === '\t' && withDelimiter.length / lines.length >= 0.3 && mode >= 2) {
      score += 60;
    }
    if (score > bestScore) {
      bestScore = score;
      best = delimiter;
    }
  }
  return best;
}

function countOutsideQuotes(
  line: string,
  delimiter: string,
): { count: number; betweenDigits: number } {
  let count = 0;
  let betweenDigits = 0;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') i++;
      else inQuotes = !inQuotes;
    } else if (ch === delimiter && !inQuotes) {
      count++;
      if (/\d/.test(line[i - 1] ?? '') && /\d/.test(line[i + 1] ?? '')) {
        betweenDigits++;
      }
    }
  }
  return { count, betweenDigits };
}

function mostCommon(values: number[]): number {
  const freq = new Map<number, number>();
  for (const v of values) freq.set(v, (freq.get(v) ?? 0) + 1);
  return [...freq.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/** Parser CSV/TSV con comillas, comillas escapadas y saltos dentro de celda. */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const clean = text.replace(/^\ufeff/, '');

  const endCell = () => {
    row.push(cell);
    cell = '';
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell === '') {
      inQuotes = true;
    } else if (ch === delimiter) {
      endCell();
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      endRow();
    } else if (ch === '\n') {
      endRow();
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length > 0) endRow();
  // Fuera las filas completamente vacías del final.
  while (rows.length > 0 && rows[rows.length - 1].every((c) => c.trim() === '')) {
    rows.pop();
  }
  return rows;
}
