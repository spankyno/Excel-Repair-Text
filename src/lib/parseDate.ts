import { cleanText, MAX_VALUE_LENGTH } from './parseNumber';

export interface ParsedDate {
  /** Fecha en UTC; Excel la guarda como número de serie sin zona horaria. */
  date: Date;
  hasTime: boolean;
  /** Día y mes intercambiables (03/04/2026): se interpreta día/mes, como en España. */
  ambiguousDayMonth: boolean;
}

const MONTHS: Record<string, number> = {
  ene: 1, enero: 1, feb: 2, febrero: 2, mar: 3, marzo: 3, abr: 4, abril: 4,
  may: 5, mayo: 5, jun: 6, junio: 6, jul: 7, julio: 7, ago: 8, agosto: 8,
  sep: 9, sept: 9, septiembre: 9, oct: 10, octubre: 10, nov: 11, noviembre: 11,
  dic: 12, diciembre: 12,
};

function build(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  ambiguousDayMonth = false,
): ParsedDate | null {
  if (year < 100) year += year <= 29 ? 2000 : 1900;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (hour > 23 || minute > 59 || second > 59) return null;
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  // Rechaza fechas imposibles tipo 31/02/2026, que Date desplazaría en silencio.
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return { date, hasTime: hour !== 0 || minute !== 0 || second !== 0, ambiguousDayMonth };
}

const TIME = String.raw`(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?`;

/** Interpreta una fecha guardada como texto (formatos habituales en España). */
export function parseDateText(raw: string, monthFirst = false): ParsedDate | null {
  const s = cleanText(raw);
  if (!s || s.length > MAX_VALUE_LENGTH) return null;

  // ISO: 2026-12-21, 2026-12-21 13:45
  let m = s.match(new RegExp(String.raw`^(\d{4})-(\d{1,2})-(\d{1,2})${TIME}$`));
  if (m) return build(+m[1], +m[2], +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));

  // Día/mes/año con /, - o .: 21/12/2026, 21-12-26, 21.12.2026 13:45
  m = s.match(new RegExp(String.raw`^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})${TIME}$`));
  if (m) {
    const first = +m[1];
    const second = +m[2];
    const ambiguous = first <= 12 && second <= 12 && first !== second;
    if ((first <= 12 && second > 12) || (monthFirst && ambiguous)) {
      // Mes/día (en-US).
      return build(+m[3], first, second, +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0), ambiguous);
    }
    return build(
      +m[3], second, first,
      +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0),
      ambiguous,
    );
  }

  // 21 de diciembre de 2026 / 21 dic 2026
  m = s
    .toLowerCase()
    .match(/^(\d{1,2})(?:\s+de)?\s+([a-záéíóú]+)\.?(?:\s+de)?\s+(\d{4})$/);
  if (m) {
    const month = MONTHS[m[2].normalize('NFD').replace(/[\u0300-\u036f]/g, '')];
    if (month) return build(+m[3], month, +m[1]);
  }

  return null;
}

/** Orden día/mes que demuestran las fechas inequívocas de una columna. */
export function detectDateOrder(texts: string[]): 'dmy' | 'mdy' | 'mixto' {
  let dmy = false;
  let mdy = false;
  for (const raw of texts) {
    const m = cleanText(raw).match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.]\d{2,4}/);
    if (!m) continue;
    if (+m[1] > 12 && +m[2] <= 12) dmy = true;
    if (+m[2] > 12 && +m[1] <= 12) mdy = true;
  }
  return mdy ? (dmy ? 'mixto' : 'mdy') : 'dmy';
}

export function looksLikeDate(raw: string): boolean {
  return parseDateText(raw) !== null;
}

/** Número de serie de Excel para una fecha UTC (época 1899-12-30). */
export function excelSerial(date: Date): number {
  return (date.getTime() - Date.UTC(1899, 11, 30)) / 86_400_000;
}

export function displayDate(parsed: ParsedDate): string {
  const d = parsed.date;
  const pad = (n: number) => String(n).padStart(2, '0');
  const base = `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  return parsed.hasTime
    ? `${base} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
    : base;
}
