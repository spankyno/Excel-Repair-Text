import type { Locale } from './types';

export interface ParsedNumber {
  value: number;
  kind: 'numero' | 'porcentaje' | 'moneda';
  currency?: string;
  decimals: number;
  /** Un solo separador con 3 dígitos detrás: 1.234 puede ser 1234 o 1,234. */
  ambiguous: boolean;
  scientific: boolean;
}

const CURRENCIES: Record<string, string> = {
  '€': '€',
  $: '$',
  '£': '£',
  EUR: '€',
  USD: '$',
  GBP: '£',
};

/** Quita espacios de no separación y similares, y el apóstrofo inicial de Excel. */
export function cleanText(raw: string): string {
  let s = raw.replace(/[\u00a0\u202f\u2009\u2007]/g, ' ').trim();
  if (s.startsWith("'") || s.startsWith('\u2019')) s = s.slice(1).trim();
  return s;
}

/**
 * Ningún número o fecha real es tan largo. El tope evita que una celda
 * preparada a propósito bloquee las expresiones regulares (coste cuadrático).
 */
export const MAX_VALUE_LENGTH = 64;

/** ¿Parece un número aunque no se pueda interpretar con seguridad? */
export function looksNumeric(raw: string): boolean {
  const s = cleanText(raw);
  if (s.length > MAX_VALUE_LENGTH || !/\d/.test(s)) return false;
  // Solo dígitos, separadores, signos, moneda, porcentaje y espacios.
  return /^[\d\s.,+\-()€$£%eE]+$/.test(s) || /^\d[\d\s.,]*\s?(EUR|USD|GBP)$/i.test(s);
}

/** Ceros iniciales tipo identificador: 00123, 0123. No cuenta 0,15 ni 0. */
export function hasLeadingZeroId(raw: string): boolean {
  const s = cleanText(raw).replace(/^[+-]/, '');
  return /^0\d+$/.test(s);
}

/** Dígitos significativos del texto (para proteger lo que Excel redondearía). */
export function significantDigits(raw: string): number {
  const digits = cleanText(raw).replace(/\D/g, '').replace(/^0+/, '');
  return digits.length;
}

function validThousandsGroups(intPart: string, sep: string): boolean {
  const groups = intPart.split(sep);
  if (groups.length < 2) return false;
  if (!/^\d{1,3}$/.test(groups[0])) return false;
  return groups.slice(1).every((g) => /^\d{3}$/.test(g));
}

/**
 * Interpreta un número guardado como texto.
 * Locales es-ES (1.234,56) y en-US (1,234.56), negativos contables (378,38)
 * y 378,38-, moneda, porcentaje real (15 % -> 0,15), notación científica.
 * Si el texto es ambiguo y no hay locale de columna que lo resuelva, lo marca
 * como ambiguous en vez de adivinar.
 */
export function parseNumericText(raw: string, locale?: Locale): ParsedNumber | null {
  let s = cleanText(raw);
  if (!s || s.length > MAX_VALUE_LENGTH || !/\d/.test(s)) return null;

  let kind: ParsedNumber['kind'] = 'numero';
  let currency: string | undefined;
  let negative = false;

  // Negativo contable antes que la moneda: (378,38 €)
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1).trim();
  }

  if (s.endsWith('%')) {
    kind = 'porcentaje';
    s = s.slice(0, -1).trim();
  }

  const currencyMatch =
    s.match(/^([€$£])\s*(.+)$/) ??
    s.match(/^(.+?)\s*([€$£])$/) ??
    s.match(/^(.+?)\s*(EUR|USD|GBP)$/i) ??
    s.match(/^(EUR|USD|GBP)\s*(.+)$/i);
  if (currencyMatch) {
    const symbol = CURRENCIES[currencyMatch[1].toUpperCase()] ?? CURRENCIES[currencyMatch[2]?.toUpperCase() ?? ''];
    const rest = CURRENCIES[currencyMatch[1].toUpperCase()] ? currencyMatch[2] : currencyMatch[1];
    if (symbol && rest) {
      if (kind === 'porcentaje') return null;
      kind = 'moneda';
      currency = symbol;
      s = rest.trim();
    }
  }

  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1).trim();
  }
  if (s.endsWith('-')) {
    negative = true;
    s = s.slice(0, -1).trim();
  }
  s = s.replace(/\u2212/g, '-');
  if (s.startsWith('+')) s = s.slice(1).trim();
  if (s.startsWith('-')) {
    negative = !negative;
    s = s.slice(1).trim();
  }

  // Espacios como separador de miles: 1 234 567,89
  if (/\d\s\d/.test(s)) {
    if (!/^\d{1,3}( \d{3})*([.,]\d+)?$/.test(s)) return null;
    s = s.replace(/ /g, '');
  }
  if (/\s/.test(s)) return null;

  // Notación científica: 1,23E+05 / 1.23e-4
  const sci = s.match(/^(\d+(?:[.,]\d+)?)[eE]([+-]?\d+)$/);
  if (sci) {
    const mantissa = Number(sci[1].replace(',', '.'));
    const value = mantissa * 10 ** Number(sci[2]);
    if (!Number.isFinite(value)) return null;
    // «12E4» sin signo ni decimales suele ser una referencia, no notación científica.
    const unclear = !/[.,]|[eE][+-]/.test(s);
    return finish(value, kind, currency, 0, unclear, true, negative);
  }

  if (!/^[\d.,]+$/.test(s)) return null;

  const hasDot = s.includes('.');
  const hasComma = s.includes(',');
  let intDigits = '';
  let decDigits = '';
  let ambiguous = false;

  if (hasDot && hasComma) {
    const decSep = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
    const thouSep = decSep === ',' ? '.' : ',';
    const cut = s.lastIndexOf(decSep);
    const intPart = s.slice(0, cut);
    decDigits = s.slice(cut + 1);
    if (!/^\d+$/.test(decDigits)) return null;
    if (!validThousandsGroups(intPart, thouSep)) return null;
    intDigits = intPart.split(thouSep).join('');
  } else if (hasComma || hasDot) {
    const sep = hasComma ? ',' : '.';
    const parts = s.split(sep);
    if (parts.some((p) => p === '')) return null;
    if (parts.length > 2) {
      // Varios separadores iguales: solo pueden ser miles (1.234.567 / 1,234,567).
      if (!validThousandsGroups(s, sep)) return null;
      intDigits = parts.join('');
    } else {
      const [before, after] = parts;
      const couldBeThousands =
        after.length === 3 && before.length <= 3 && !before.startsWith('0');
      if (couldBeThousands) {
        // 1.234 / 1,234: depende del locale de la columna.
        const thousandsLocale: Locale = sep === '.' ? 'es-ES' : 'en-US';
        if (locale === thousandsLocale) {
          intDigits = before + after;
        } else if (locale) {
          intDigits = before;
          decDigits = after;
        } else {
          ambiguous = true;
          // Interpretación provisional es-ES, solo para mostrarla en la vista previa.
          if (sep === '.') intDigits = before + after;
          else {
            intDigits = before;
            decDigits = after;
          }
        }
      } else {
        intDigits = before;
        decDigits = after;
      }
    }
  } else {
    intDigits = s;
  }

  if (!/^\d+$/.test(intDigits)) return null;
  const value = Number(decDigits ? `${intDigits}.${decDigits}` : intDigits);
  if (!Number.isFinite(value)) return null;
  return finish(value, kind, currency, decDigits.length, ambiguous, false, negative);
}

function finish(
  value: number,
  kind: ParsedNumber['kind'],
  currency: string | undefined,
  decimals: number,
  ambiguous: boolean,
  scientific: boolean,
  negative: boolean,
): ParsedNumber {
  let v = negative ? -value : value;
  if (kind === 'porcentaje') v = v / 100;
  return { value: v, kind, currency, decimals, ambiguous, scientific };
}

/** Formato numérico de Excel acorde a lo que el texto ya expresaba. */
export function excelFormat(parsed: ParsedNumber): string {
  if (parsed.scientific) return '0.00E+00';
  const dec = Math.min(parsed.decimals, 10);
  const decPart = dec > 0 ? `.${'0'.repeat(dec)}` : '';
  if (parsed.kind === 'porcentaje') return `0${decPart}%`;
  if (parsed.kind === 'moneda') {
    const base = `#,##0${dec > 0 ? decPart : '.00'}`;
    return parsed.currency === '€' ? `${base} "€"` : `"${parsed.currency ?? '€'}"${base}`;
  }
  return `#,##0${decPart}`;
}

// Crear un Intl.NumberFormat es caro: se reutiliza uno por configuración.
const formatters = new Map<string, Intl.NumberFormat>();
function formatter(options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = JSON.stringify(options);
  let found = formatters.get(key);
  if (!found) formatters.set(key, (found = new Intl.NumberFormat('es-ES', options)));
  return found;
}

/** Cómo se verá el valor ya reparado, para la vista previa. */
export function displayValue(parsed: ParsedNumber): string {
  const fmt = formatter({
    minimumFractionDigits: Math.min(parsed.decimals, 10),
    maximumFractionDigits: Math.min(Math.max(parsed.decimals, 0), 10),
  });
  if (parsed.kind === 'porcentaje') {
    return `${fmt.format(parsed.value * 100)} %`;
  }
  if (parsed.kind === 'moneda') {
    const money = formatter({
      style: 'currency',
      currency: parsed.currency === '$' ? 'USD' : parsed.currency === '£' ? 'GBP' : 'EUR',
    });
    return money.format(parsed.value);
  }
  if (parsed.scientific) return parsed.value.toExponential(2).replace('.', ',');
  return fmt.format(parsed.value);
}
