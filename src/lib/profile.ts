import { detectDateOrder, displayDate, parseDateText } from './parseDate';
import {
  cleanText,
  displayValue,
  excelFormat,
  hasLeadingZeroId,
  looksNumeric,
  parseNumericText,
  significantDigits,
} from './parseNumber';
import type {
  CellChange,
  ColumnProfile,
  Locale,
  ProfileKind,
  SheetAnalysis,
} from './types';

/** Celda tal como viene del archivo: texto, número real, o ninguna de las dos. */
export interface GridCell {
  text: string | null;
  number: number | null;
}

export const emptyCell: GridCell = { text: null, number: null };

function normalizeHeader(header: string): string {
  return header
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

const HEADER_RULES: { profile: ProfileKind; pattern: RegExp }[] = [
  { profile: 'fecha', pattern: /\b(fecha|dia|vencimiento|emision|nacimiento|alta|baja|plazo)\b/ },
  { profile: 'porcentaje', pattern: /(porcentaje|%|\biva\b|descuento|\btipo\b|tasa|interes|margen)/ },
  {
    profile: 'importe',
    pattern:
      /\b(importe|precio|total|saldo|coste|costo|gasto|ingreso|deuda|base|cuota|salario|sueldo|pvp|valor|euros?|haber|debe)\b|€/,
  },
  {
    profile: 'identificador',
    pattern:
      /(^|\s)(n\.?\s?[º°]|num\.)|\b(id|codigo|cod|ref|referencia|dni|nie|cif|nif|iban|cuenta|telefono|tlf|movil|cp|expediente|matricula|serie|sku|ean|isbn|tarjeta|numero de|factura|pedido|albaran|soc)(es|s)?\b/,
  },
  {
    profile: 'cantidad',
    pattern: /\b(cantidad|unidades|stock|existencias|litros|kg|peso|metros|horas|uds?\.?)\b/,
  },
];

export function profileFromHeader(header: string): ProfileKind | null {
  const h = normalizeHeader(header);
  if (!h) return null;
  for (const rule of HEADER_RULES) {
    if (rule.pattern.test(h)) return rule.profile;
  }
  return null;
}

/** Locale de la columna según la evidencia de sus propias celdas. */
export function detectLocale(texts: string[]): Locale | 'mixto' | '—' {
  let es = 0;
  let en = 0;
  for (const raw of texts) {
    const s = cleanText(raw).replace(/[€$£%\s()+-]/g, '');
    if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s) || /^\d+,\d{1,2}$/.test(s)) es++;
    else if (/^\d{1,3}(,\d{3})+\.\d+$/.test(s) || /^\d+\.\d{1,2}$/.test(s)) en++;
  }
  if (es === 0 && en === 0) return '—';
  const total = es + en;
  if (es / total >= 0.7) return 'es-ES';
  if (en / total >= 0.7) return 'en-US';
  return 'mixto';
}

/**
 * Columna de códigos largos: enteros de 9+ dígitos y la misma longitud
 * (cuentas contables tipo 6010000000). Convertirlos a número no cambia el
 * valor, pero sí el tipo y la presentación: se protegen como identificadores.
 */
function isLongCodeColumn(texts: string[]): boolean {
  const codes = texts.filter((t) => /^\d{9,}$/.test(cleanText(t)));
  // El ratio se mide sobre las celdas numéricas: en un balance la misma
  // columna lleva etiquetas de sección en texto entre las cuentas.
  const numeric = texts.filter((t) => looksNumeric(t));
  if (codes.length < 3 || codes.length / Math.max(numeric.length, 1) < 0.8) return false;
  const lengths = new Set(codes.map((t) => cleanText(t).length));
  return lengths.size === 1;
}

export function columnLetter(col: number): string {
  let n = col;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

interface ColumnData {
  header: string;
  profile: ProfileKind;
  locale: Locale | 'mixto' | '—';
  textCells: number;
  numericCells: number;
  existingTotal: number;
  hasNumeric: boolean;
  dateOrder: 'dmy' | 'mdy' | 'mixto';
}

function profileColumn(
  header: string,
  cells: GridCell[],
): ColumnData {
  const texts = cells.map((c) => c.text).filter((t): t is string => t !== null && t.trim() !== '');
  const numericCells = cells.filter((c) => c.number !== null);
  const locale = detectLocale(texts);

  let profile = profileFromHeader(header);
  if (!profile && texts.length > 0) {
    const ratio = (fn: (t: string) => boolean) =>
      texts.filter(fn).length / texts.length;
    if (ratio((t) => parseDateText(t) !== null) >= 0.6) profile = 'fecha';
    else if (ratio((t) => cleanText(t).endsWith('%')) >= 0.6) profile = 'porcentaje';
    else if (ratio((t) => /[€$£]/.test(t)) >= 0.6) profile = 'importe';
    else if (
      ratio((t) => hasLeadingZeroId(t) || significantDigits(t) > 15) >= 0.5 &&
      ratio((t) => looksNumeric(t)) >= 0.8
    ) {
      profile = 'identificador';
    } else if (isLongCodeColumn(texts)) profile = 'identificador';
    else if (ratio((t) => looksNumeric(t)) >= 0.6) profile = 'numero';
    else profile = 'texto';
  }

  return {
    header,
    profile: profile ?? 'texto',
    locale,
    textCells: texts.length,
    numericCells: numericCells.length,
    existingTotal: numericCells.reduce((sum, c) => sum + (c.number ?? 0), 0),
    hasNumeric: numericCells.length > 0,
    dateOrder: detectDateOrder(texts),
  };
}

/**
 * Analiza una hoja ya convertida a rejilla: perfila cada columna y decide
 * celda a celda qué se convierte, qué se protege y qué es dudoso.
 * La primera fila no vacía se trata como cabecera si parece cabecera
 * (mayoría de celdas de texto no numérico).
 */
export function analyzeGrid(
  sheetName: string,
  grid: GridCell[][],
  options: { date1904?: boolean } = {},
): { sheet: SheetAnalysis; changes: CellChange[] } {
  const rowCount = grid.length;
  const colCount = grid.reduce((max, row) => Math.max(max, row.length), 0);

  // Cabecera: la fila más «de títulos» entre las diez primeras, para saltar
  // bloques de título de informes (p. ej. SAP, cabecera en la fila 6) y
  // una posible fila de título general sobre la tabla.
  let headerRow = -1;
  let headerScore = 0;
  for (let r = 0; r < Math.min(rowCount, 10); r++) {
    const filled = (grid[r] ?? []).filter(
      (c) => c.number !== null || (c.text !== null && c.text.trim() !== ''),
    );
    if (filled.length === 0) continue;
    const texty = filled.filter(
      (c) => c.text !== null && c.text.trim() !== '' && !looksNumeric(c.text) && !parseDateText(c.text),
    );
    if (texty.length >= Math.ceil(filled.length / 2) && texty.length > headerScore) {
      headerRow = r;
      headerScore = texty.length;
    }
    if (headerRow >= 0 && r > headerRow + 1) break;
  }

  // Se recorren solo las celdas que existen: una celda suelta en XFD1048576
  // no puede obligar a visitar miles de millones de posiciones vacías.
  const columnCells: GridCell[][] = Array.from({ length: colCount }, () => []);
  grid.forEach((row, r) => {
    if (r <= headerRow) return;
    row.forEach((cell, c) => columnCells[c].push(cell));
  });

  const columns: ColumnData[] = columnCells.map((cells, c) => {
    const headerCell = headerRow >= 0 ? grid[headerRow][c] : undefined;
    const header =
      headerCell?.text?.trim() ||
      (headerCell?.number != null ? String(headerCell.number) : `Columna ${columnLetter(c + 1)}`);
    return profileColumn(header, cells);
  });

  const changes: CellChange[] = [];
  grid.forEach((row, r) => {
    if (r <= headerRow) return;
    row.forEach((cell, c) => {
      if (cell.text === null || cell.text.trim() === '') return;
      const change = decideCell(sheetName, r + 1, c + 1, columns[c], cell.text, options.date1904 ?? false);
      if (change) changes.push(change);
    });
  });

  return {
    sheet: {
      name: sheetName,
      rows: rowCount,
      cols: colCount,
      columns: columns.map((c, i) => ({
        sheet: sheetName,
        col: i + 1,
        header: c.header,
        profile: c.profile,
        locale: c.locale,
        textCells: c.textCells,
        numericCells: c.numericCells,
        existingTotal: c.existingTotal,
        hasNumeric: c.hasNumeric,
      })) satisfies ColumnProfile[],
    },
    changes,
  };
}

function decideCell(
  sheet: string,
  row: number,
  col: number,
  column: ColumnData,
  rawText: string,
  date1904: boolean,
): CellChange | null {
  const before = rawText;
  const base = {
    id: `${sheet}!${columnLetter(col)}${row}`,
    sheet,
    address: `${columnLetter(col)}${row}`,
    row,
    col,
    header: column.header,
    profile: column.profile,
    before,
  };
  const numericLike = looksNumeric(rawText);
  const date = parseDateText(rawText, column.dateOrder === 'mdy');

  // Identificadores: se protegen aunque parezcan números perfectos.
  if (column.profile === 'identificador' && (numericLike || date)) {
    return {
      ...base,
      status: 'protegida',
      kind: 'numero',
      after: before,
      reason: 'Columna de identificador: convertirlo podría perder ceros o precisión.',
      value: 0,
      format: '@',
    };
  }
  if (hasLeadingZeroId(rawText)) {
    return {
      ...base,
      status: 'protegida',
      kind: 'numero',
      after: before,
      reason: 'Ceros iniciales: al convertirlo se perderían (parece un código).',
      value: 0,
      format: '@',
    };
  }
  if (numericLike && significantDigits(rawText) > 15) {
    return {
      ...base,
      status: 'protegida',
      kind: 'numero',
      after: before,
      reason: 'Más de 15 dígitos: Excel redondearía el final y se perdería precisión.',
      value: 0,
      format: '@',
    };
  }

  /** Lo que no se puede convertir con seguridad no se puede ni marcar. */
  const locked = (reason: string): CellChange => ({
    ...base,
    status: 'protegida',
    kind: 'numero',
    after: before,
    reason,
    value: 0,
    format: '@',
  });
  if (/^\s*'?\+\d{9,}\s*$/.test(rawText)) {
    return locked('Parece un teléfono con prefijo internacional.');
  }
  const minDate = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1900, 2, 1);
  if (date && date.date.getTime() < minDate) {
    return locked('Fecha anterior a las que Excel puede representar correctamente.');
  }

  // Fechas texto -> fecha real.
  if (date) {
    return {
      ...base,
      // «1.2.10» puede ser una versión o un capítulo; y si la columna mezcla
      // día/mes con mes/día, no se adivina.
      status:
        /^\d{1,2}\.\d{1,2}\.\d{2}$/.test(cleanText(rawText)) ||
        (column.dateOrder === 'mixto' && date.ambiguousDayMonth)
          ? 'dudosa'
          : 'convertir',
      kind: 'fecha',
      after: displayDate(date),
      reason: date.ambiguousDayMonth
        ? `Fecha en texto, interpretada como ${column.dateOrder === 'mdy' ? 'mes/día' : 'día/mes'}/año.`
        : 'Fecha en texto: pasará a fecha real de Excel.',
      value: date.date.toISOString(),
      format: date.hasTime ? 'dd/mm/yyyy hh:mm' : 'dd/mm/yyyy',
    };
  }

  if (!numericLike) return null;

  const locale =
    column.locale === 'es-ES' || column.locale === 'en-US' ? column.locale : undefined;
  const parsed = parseNumericText(rawText, locale);
  if (!parsed) {
    return locked('Parece un número, pero no se puede interpretar: se deja como está.');
  }

  const kind =
    parsed.kind === 'porcentaje'
      ? 'porcentaje'
      : parsed.kind === 'moneda'
        ? 'moneda'
        : 'numero';
  const reasons: Record<string, string> = {
    porcentaje: 'Porcentaje en texto: 15 % se guarda como 0,15 con formato %.',
    moneda: 'Importe con moneda en texto: pasará a número con formato de moneda.',
    numero:
      column.profile === 'importe'
        ? 'Importe en texto: Excel no lo sumaba; como número sí.'
        : 'Número en texto: pasará a número de verdad.',
  };

  if (parsed.ambiguous) {
    return {
      ...base,
      status: 'dudosa',
      kind,
      after: displayValue(parsed),
      reason:
        'Ambiguo sin más contexto en la columna (¿miles o decimales?): revísalo antes de convertirlo.',
      value: parsed.value,
      format: excelFormat(parsed),
    };
  }

  return {
    ...base,
    status: 'convertir',
    kind,
    after: displayValue(parsed),
    reason: reasons[kind],
    value: parsed.value,
    format: excelFormat(parsed),
  };
}

/** Totales de columna antes/después según las conversiones activadas. */
export function columnTotals(
  column: ColumnProfile,
  changes: CellChange[],
  enabled: Set<string>,
): { before: number; after: number } {
  let added = 0;
  for (const change of changes) {
    if (
      change.sheet === column.sheet &&
      change.col === column.col &&
      change.kind !== 'fecha' &&
      change.status !== 'protegida' &&
      enabled.has(change.id) &&
      typeof change.value === 'number'
    ) {
      added += change.value;
    }
  }
  return { before: column.existingTotal, after: column.existingTotal + added };
}
