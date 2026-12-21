import { describe, expect, it } from 'vitest';
import { excelSerial, parseDateText } from '../src/lib/parseDate';

describe('parseDateText', () => {
  it('día/mes/año español', () => {
    const parsed = parseDateText('21/12/2026');
    expect(parsed?.date.toISOString()).toBe('2026-12-21T00:00:00.000Z');
    expect(parsed?.ambiguousDayMonth).toBe(false);
  });

  it('ISO y con hora', () => {
    expect(parseDateText('2026-12-21')?.date.toISOString()).toBe(
      '2026-12-21T00:00:00.000Z',
    );
    const withTime = parseDateText('21/12/2026 13:45');
    expect(withTime?.hasTime).toBe(true);
    expect(withTime?.date.toISOString()).toBe('2026-12-21T13:45:00.000Z');
  });

  it('mes en texto en español', () => {
    expect(parseDateText('21 de diciembre de 2026')?.date.toISOString()).toBe(
      '2026-12-21T00:00:00.000Z',
    );
    expect(parseDateText('3 ene 2027')?.date.toISOString()).toBe(
      '2027-01-03T00:00:00.000Z',
    );
  });

  it('día y mes intercambiables se marcan y se leen día/mes', () => {
    const parsed = parseDateText('03/04/2026');
    expect(parsed?.ambiguousDayMonth).toBe(true);
    expect(parsed?.date.toISOString()).toBe('2026-04-03T00:00:00.000Z');
    // 12/25 solo puede ser mes/día.
    expect(parseDateText('12/25/2026')?.date.toISOString()).toBe(
      '2026-12-25T00:00:00.000Z',
    );
  });

  it('rechaza fechas imposibles', () => {
    expect(parseDateText('31/02/2026')).toBeNull();
    expect(parseDateText('21/13/2026')).toBeNull();
    expect(parseDateText('no es fecha')).toBeNull();
  });

  it('número de serie de Excel', () => {
    // 21/12/2026 en Excel es el serie 46377 (1/1/2026 = 46023, +354 días).
    expect(excelSerial(new Date(Date.UTC(2026, 11, 21)))).toBe(46377);
  });
});
