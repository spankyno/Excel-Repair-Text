import { describe, expect, it } from 'vitest';
import {
  excelFormat,
  hasLeadingZeroId,
  parseNumericText,
  significantDigits,
} from '../src/lib/parseNumber';

describe('parseNumericText', () => {
  it('es-ES: miles con punto y decimales con coma', () => {
    expect(parseNumericText('1.234,56')?.value).toBe(1234.56);
    expect(parseNumericText('1.234.567,89')?.value).toBe(1234567.89);
    expect(parseNumericText('378,38')?.value).toBe(378.38);
  });

  it('en-US: miles con coma y decimales con punto', () => {
    expect(parseNumericText('1,234.56')?.value).toBe(1234.56);
    expect(parseNumericText('1,234,567.89')?.value).toBe(1234567.89);
    expect(parseNumericText('378.38')?.value).toBe(378.38);
  });

  it('porcentaje real: 15 % es 0,15, no 15', () => {
    const parsed = parseNumericText('15 %');
    expect(parsed?.value).toBe(0.15);
    expect(parsed?.kind).toBe('porcentaje');
    expect(excelFormat(parsed!)).toBe('0%');
    expect(parseNumericText('7,5%')?.value).toBe(0.075);
    expect(excelFormat(parseNumericText('7,50 %')!)).toBe('0.00%');
  });

  it('negativos contables y con signo detrás', () => {
    expect(parseNumericText('(378,38)')?.value).toBe(-378.38);
    expect(parseNumericText('378,38-')?.value).toBe(-378.38);
    expect(parseNumericText('-1.234,56')?.value).toBe(-1234.56);
    expect(parseNumericText('(378,38 €)')?.value).toBe(-378.38);
  });

  it('moneda con símbolo o código', () => {
    const euro = parseNumericText('1.234,56 €');
    expect(euro?.value).toBe(1234.56);
    expect(euro?.kind).toBe('moneda');
    expect(excelFormat(euro!)).toBe('#,##0.00 "€"');
    expect(parseNumericText('$1,234.56')?.value).toBe(1234.56);
    expect(parseNumericText('98,40 EUR')?.value).toBe(98.4);
  });

  it('espacios de miles, no separación y apóstrofo inicial', () => {
    expect(parseNumericText('1 234 567,89')?.value).toBe(1234567.89);
    expect(parseNumericText('1\u00a0234,56')?.value).toBe(1234.56);
    expect(parseNumericText("'00123")?.value).toBe(123);
    expect(parseNumericText('  42  ')?.value).toBe(42);
  });

  it('notación científica con coma o punto', () => {
    expect(parseNumericText('1,23E+05')?.value).toBe(123000);
    expect(parseNumericText('1.23e-4')?.value).toBeCloseTo(0.000123);
    expect(parseNumericText('1,23E+05')?.scientific).toBe(true);
  });

  it('ambiguo sin locale: 1.234 y 1,234 se marcan, no se adivinan', () => {
    expect(parseNumericText('1.234')?.ambiguous).toBe(true);
    expect(parseNumericText('1,234')?.ambiguous).toBe(true);
    expect(parseNumericText('0,750')?.ambiguous).toBe(false);
    expect(parseNumericText('0,750')?.value).toBe(0.75);
  });

  it('el locale de la columna resuelve la ambigüedad', () => {
    expect(parseNumericText('1.234', 'es-ES')?.value).toBe(1234);
    expect(parseNumericText('1.234', 'en-US')?.value).toBe(1.234);
    expect(parseNumericText('1,234', 'es-ES')?.value).toBe(1.234);
    expect(parseNumericText('1,234', 'en-US')?.value).toBe(1234);
    expect(parseNumericText('1.234', 'es-ES')?.ambiguous).toBe(false);
  });

  it('rechaza lo que no es un número seguro', () => {
    expect(parseNumericText('hola')).toBeNull();
    expect(parseNumericText('12a34')).toBeNull();
    expect(parseNumericText('1.2.3,4,5')).toBeNull();
    expect(parseNumericText('')).toBeNull();
    expect(parseNumericText('1.234,56 € aprox')).toBeNull();
  });

  it('ceros iniciales y dígitos significativos', () => {
    expect(hasLeadingZeroId('00123')).toBe(true);
    expect(hasLeadingZeroId('0123')).toBe(true);
    expect(hasLeadingZeroId('0,15')).toBe(false);
    expect(hasLeadingZeroId('0')).toBe(false);
    expect(significantDigits('1234567890123456')).toBe(16);
    expect(significantDigits('00123')).toBe(3);
  });
});
