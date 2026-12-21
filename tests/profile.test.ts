import { describe, expect, it } from 'vitest';
import { analyzeGrid, columnTotals, type GridCell } from '../src/lib/profile';
import { SAMPLE_CSV } from '../src/lib/sample';
import { parseDelimited } from '../src/lib/delimited';

function grid(rows: (string | number | null)[][]): GridCell[][] {
  return rows.map((row) =>
    row.map((cell) =>
      cell === null
        ? { text: null, number: null }
        : typeof cell === 'number'
          ? { text: null, number: cell }
          : { text: cell, number: null },
    ),
  );
}

describe('analyzeGrid', () => {
  it('perfila columnas y decide celda a celda (ejemplo de la app)', () => {
    const rows = parseDelimited(SAMPLE_CSV, ';');
    const { sheet, changes } = analyzeGrid(
      'Datos',
      rows.map((row) => row.map((text) => ({ text, number: null }))),
    );
    const profiles = Object.fromEntries(sheet.columns.map((c) => [c.header, c.profile]));
    expect(profiles['Código']).toBe('identificador');
    expect(profiles['Cliente']).toBe('texto');
    expect(profiles['Importe']).toBe('importe');
    expect(profiles['Descuento']).toBe('porcentaje');
    expect(profiles['Fecha']).toBe('fecha');
    expect(profiles['Unidades']).toBe('cantidad');

    const byAddress = new Map(changes.map((c) => [c.address, c]));
    // Código con ceros: protegido.
    expect(byAddress.get('A2')?.status).toBe('protegida');
    // Importe con moneda, contable y signo detrás.
    expect(byAddress.get('C2')?.value).toBe(1234.56);
    expect(byAddress.get('C3')?.value).toBe(-378.38);
    expect(byAddress.get('C5')?.value).toBe(-98.4);
    // Porcentaje real.
    expect(byAddress.get('D2')?.value).toBe(0.15);
    expect(byAddress.get('D2')?.format).toBe('0%');
    // Fechas en tres formatos.
    expect(byAddress.get('E2')?.kind).toBe('fecha');
    expect(byAddress.get('E4')?.value).toBe('2027-02-14T00:00:00.000Z');
    expect(byAddress.get('E5')?.value).toBe('2027-03-15T00:00:00.000Z');
    // Medida ambigua sin contexto: dudosa; 0,750 no lo es.
    expect(byAddress.get('G2')?.status).toBe('dudosa');
    expect(byAddress.get('G4')?.status).toBe('convertir');
    expect(byAddress.get('G4')?.value).toBe(0.75);
  });

  it('el locale de la columna resuelve 1.234 como miles en es-ES', () => {
    const { changes } = analyzeGrid(
      'Hoja',
      grid([
        ['Importe'],
        ['1.234,56'],
        ['2.500'],
        ['98,40'],
      ]),
    );
    const byAddress = new Map(changes.map((c) => [c.address, c]));
    expect(byAddress.get('A3')?.status).toBe('convertir');
    expect(byAddress.get('A3')?.value).toBe(2500);
  });

  it('protege más de 15 dígitos aunque la columna sea numérica', () => {
    const { changes } = analyzeGrid(
      'Hoja',
      grid([['Valor'], ['1234567890123456'], ['42']]),
    );
    expect(changes[0].status).toBe('protegida');
    expect(changes[1].status).toBe('convertir');
  });

  it('totales antes/después con números que ya suman', () => {
    const { sheet, changes } = analyzeGrid(
      'Hoja',
      grid([
        ['Importe'],
        [100],
        ['1.234,56'],
        ['(34,56)'],
      ]),
    );
    const column = sheet.columns[0];
    const enabled = new Set(changes.map((c) => c.id));
    const totals = columnTotals(column, changes, enabled);
    expect(totals.before).toBe(100);
    expect(totals.after).toBe(1300);
    const none = columnTotals(column, changes, new Set());
    expect(none.after).toBe(100);
  });

  it('sin cabecera: la primera fila de datos no se pierde', () => {
    const { changes } = analyzeGrid(
      'Hoja',
      grid([
        ['1.234,56', '15 %'],
        ['98,40', '7,5 %'],
      ]),
    );
    expect(changes).toHaveLength(4);
    expect(changes[0].address).toBe('A1');
  });

  it('informe tipo SAP: cabecera en la fila 6 y cuentas protegidas', () => {
    const { sheet, changes } = analyzeGrid(
      'Datos',
      grid([
        ['Empresa de ejemplo Balance Hora 15:17'],
        ['Madrid Ledger Pág. 1'],
        [null],
        ['Sociedad', null, null, null, null, '7690', 'División', null, '****'],
        [null],
        [null, 'S', 'Soc.', 'Div.', 'Textos', null, null, null, null, 'Periodo', null, 'Comparación'],
        [null, null, null, null, null, null, null, null, null, '(2026.01-2026.11)'],
        [null],
        [null, null, '7690', null, '6010000000', null, null, 'Compras', null, null, '107.810,02'],
        [null, null, '7690', null, '6020000000', null, null, 'Otros', null, null, '210.011,77'],
        [null, null, '7690', null, '6110000000', null, null, 'Variación', null, null, '10.653,37'],
      ]),
    );
    const byAddress = new Map(changes.map((c) => [c.address, c]));
    // Importe intacto en su columna.
    expect(byAddress.get('K9')?.value).toBe(107810.02);
    expect(byAddress.get('K9')?.status).toBe('convertir');
    // Cuenta contable y sociedad: protegidas, no se convierten.
    expect(byAddress.get('E9')?.status).toBe('protegida');
    expect(byAddress.get('C9')?.status).toBe('protegida');
    expect(sheet.columns[4].profile).toBe('identificador');
  });

  it('texto normal no genera cambios', () => {
    const { changes } = analyzeGrid(
      'Hoja',
      grid([
        ['Cliente', 'Ciudad'],
        ['Ana García', 'Burgos'],
        ['Luis Pérez', 'León'],
      ]),
    );
    expect(changes).toHaveLength(0);
  });
});
