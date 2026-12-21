import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildReport } from '../src/lib/report';
import { analyzeFile, applyRepairs } from '../src/lib/workbook';

/** Libro de prueba con todo lo que hay que conservar. */
async function buildSampleWorkbook(): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Ventas');
  sheet.getColumn(1).width = 18;
  sheet.getColumn(2).width = 22;
  sheet.getColumn(3).width = 14;
  sheet.mergeCells('A1:C1');
  const title = sheet.getCell('A1');
  title.value = 'Ventas 2026';
  title.font = { bold: true, size: 14, color: { argb: 'FF16A34A' } };
  sheet.addRow(['Código', 'Importe', 'Descuento']);
  sheet.addRow(['00123', '1.234,56 €', '15 %']);
  sheet.addRow(['00456', '(378,38)', '7,5 %']);
  const importe = sheet.getCell('B3');
  importe.font = { italic: true };
  importe.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } };
  importe.note = 'Revisado por Carmen';
  sheet.getCell('B5').value = { formula: 'SUM(B3:B4)', result: 856.18 };
  sheet.getCell('A5').value = 'Total';

  const second = workbook.addWorksheet('Fechas');
  second.addRow(['Fecha', 'Unidades']);
  second.addRow(['21/12/2026', '3']);
  second.addRow(['2027-01-03', '12']);

  const buffer = await workbook.xlsx.writeBuffer();
  return buffer as ArrayBuffer;
}

describe('libro .xlsx: análisis y reparación conservando el libro', () => {
  it('analiza todas las hojas y protege identificadores', async () => {
    const buffer = await buildSampleWorkbook();
    const { analysis } = await analyzeFile('ventas.xlsx', buffer);
    expect(analysis.sheets.map((s) => s.name)).toEqual(['Ventas', 'Fechas']);
    const byId = new Map(analysis.changes.map((c) => [c.id, c]));
    expect(byId.get('Ventas!A3')?.status).toBe('protegida');
    expect(byId.get('Ventas!B3')?.value).toBe(1234.56);
    expect(byId.get('Ventas!C3')?.value).toBe(0.15);
    expect(byId.get('Fechas!A2')?.kind).toBe('fecha');
    // La fórmula no aparece como cambio.
    expect(byId.has('Ventas!B5')).toBe(false);
  });

  it('aplica solo las celdas reparadas y conserva el resto', async () => {
    const buffer = await buildSampleWorkbook();
    const loaded = await analyzeFile('ventas.xlsx', buffer);
    const enabled = new Set(
      loaded.analysis.changes.filter((c) => c.status === 'convertir').map((c) => c.id),
    );
    const repaired = await applyRepairs(loaded, buffer, enabled);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(repaired as ExcelJS.Buffer);
    const sheet = workbook.getWorksheet('Ventas')!;

    // Valores convertidos de verdad.
    expect(sheet.getCell('B3').value).toBe(1234.56);
    expect(sheet.getCell('B3').numFmt).toContain('€');
    expect(sheet.getCell('B4').value).toBe(-378.38);
    expect(sheet.getCell('C3').value).toBe(0.15);
    expect(sheet.getCell('C3').numFmt).toBe('0%');
    // Identificador intacto, con sus ceros.
    expect(sheet.getCell('A3').value).toBe('00123');
    // Estilo, comentario, combinada, ancho y fórmula conservados.
    expect(sheet.getCell('B3').font?.italic).toBe(true);
    expect(sheet.getCell('B3').fill).toMatchObject({ fgColor: { argb: 'FFFFF2CC' } });
    expect(sheet.getCell('B3').note).toBeTruthy();
    expect(sheet.getCell('A1').value).toBe('Ventas 2026');
    expect(sheet.model.merges).toContain('A1:C1');
    expect(sheet.getColumn(2).width).toBe(22);
    expect(sheet.getCell('B5').value).toMatchObject({ formula: 'SUM(B3:B4)' });

    // Segunda hoja: fecha real y unidades numéricas.
    const second = workbook.getWorksheet('Fechas')!;
    const fecha = second.getCell('A2').value;
    expect(fecha).toBeInstanceOf(Date);
    expect((fecha as Date).toISOString()).toBe('2026-12-21T00:00:00.000Z');
    expect(second.getCell('A2').numFmt).toBe('dd/mm/yyyy');
    expect(second.getCell('B2').value).toBe(3);
  });

  it('desmarcar una conversión la deja como estaba', async () => {
    const buffer = await buildSampleWorkbook();
    const loaded = await analyzeFile('ventas.xlsx', buffer);
    const enabled = new Set<string>(); // ninguna
    const repaired = await applyRepairs(loaded, buffer, enabled);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(repaired as ExcelJS.Buffer);
    expect(workbook.getWorksheet('Ventas')!.getCell('B3').value).toBe('1.234,56 €');
  });

  it('informe con convertidas, protegidas y desmarcadas', async () => {
    const buffer = await buildSampleWorkbook();
    const loaded = await analyzeFile('ventas.xlsx', buffer);
    const enabled = new Set(['Ventas!B3']);
    const report = buildReport(loaded.analysis, enabled);
    expect(report).toContain('Hoja;Celda;Columna;Perfil;Estado;Antes;Después;Motivo');
    expect(report).toContain('Convertida');
    expect(report).toContain('Protegida (sin tocar)');
    expect(report).toContain('No convertida (desmarcada)');
  });
});

describe('entradas de texto', () => {
  it('.xls defectuoso UTF-16 tabulado se convierte a .xlsx reparado', async () => {
    const text = 'Código\tImporte\tFecha\r\n00123\t1.234,56\t21/12/2026\r\n00456\t98,40\t03/01/2027\r\n';
    const bytes: number[] = [0xff, 0xfe];
    for (const ch of text) {
      const code = ch.charCodeAt(0);
      bytes.push(code & 0xff, code >> 8);
    }
    const buffer = new Uint8Array(bytes).buffer as ArrayBuffer;
    const loaded = await analyzeFile('listado.xls', buffer);
    expect(loaded.analysis.sourceKind).toBe('texto');
    expect(loaded.analysis.encoding).toContain('UTF-16');
    expect(loaded.analysis.delimiter).toBe('tabulador');
    expect(loaded.analysis.warnings[0]).toContain('texto tabulado disfrazado');

    const enabled = new Set(
      loaded.analysis.changes.filter((c) => c.status === 'convertir').map((c) => c.id),
    );
    const repaired = await applyRepairs(loaded, buffer, enabled);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(repaired as ExcelJS.Buffer);
    const sheet = workbook.worksheets[0];
    expect(sheet.getCell('A2').value).toBe('00123');
    expect(sheet.getCell('B2').value).toBe(1234.56);
    expect(sheet.getCell('C2').value).toBeInstanceOf(Date);
    expect(sheet.getCell('A1').font?.bold).toBe(true);
  });

  it('CSV con punto y coma y comillas', async () => {
    const csv = 'Cliente;Importe\n"Ana; la grande";1.234,56\nLuis;98,40';
    const buffer = new TextEncoder().encode(csv).buffer as ArrayBuffer;
    const loaded = await analyzeFile('clientes.csv', buffer);
    expect(loaded.analysis.delimiter).toBe('punto y coma');
    const enabled = new Set(
      loaded.analysis.changes.filter((c) => c.status === 'convertir').map((c) => c.id),
    );
    const repaired = await applyRepairs(loaded, buffer, enabled);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(repaired as ExcelJS.Buffer);
    const sheet = workbook.worksheets[0];
    expect(sheet.getCell('A2').value).toBe('Ana; la grande');
    expect(sheet.getCell('B2').value).toBe(1234.56);
  });

  it('.xls binario de verdad y macros se rechazan con explicación', async () => {
    const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1]).buffer as ArrayBuffer;
    await expect(analyzeFile('viejo.xls', ole)).rejects.toThrow(/binario antiguo/);
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04]).buffer as ArrayBuffer;
    await expect(analyzeFile('macros.xlsm', zip)).rejects.toThrow(/macros/);
  });
});
