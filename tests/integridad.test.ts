import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { analyzeFile, applyRepairs } from '../src/lib/workbook';

/** Libro con partes que ExcelJS no sabe conservar, escritas a mano. */
async function fixture(date1904 = false): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Datos');
  sheet.addRow(['Concepto', 'Valor', 'Nº', 'Fecha']);
  sheet.addRow(['A', '1.234,56', '123', '25/12/2026']);
  sheet.addRow(['B', '3-5', '456', '1.2.10']);
  sheet.mergeCells('F2:G2');
  sheet.getCell('F2').value = '1.000,50';
  sheet.getCell('B4').value = { formula: 'SUM(B2:B3)', result: 0 };
  const zip = await JSZip.loadAsync((await workbook.xlsx.writeBuffer()) as ArrayBuffer);
  zip.file('xl/charts/chart1.xml', '<c:chartSpace>intacto</c:chartSpace>');
  zip.file('xl/pivotTables/pivotTable1.xml', '<pivotTableDefinition/>');
  if (date1904) {
    const xml = await zip.file('xl/workbook.xml')!.async('string');
    zip.file('xl/workbook.xml', xml.replace(/<workbookPr/, '<workbookPr date1904="1"'));
  }
  return (await zip.generateAsync({ type: 'arraybuffer' })) as ArrayBuffer;
}

async function repairAll(buffer: ArrayBuffer) {
  const loaded = await analyzeFile('x.xlsx', buffer);
  // Equivale a «Marcar visibles»: incluso las dudosas.
  const all = new Set(loaded.analysis.changes.map((c) => c.id));
  return { loaded, out: await applyRepairs(loaded, buffer, all) };
}

describe('integridad del libro', () => {
  it('solo cambia la hoja, los estilos y la orden de recálculo', async () => {
    const buffer = await fixture();
    const { out } = await repairAll(buffer);
    const a = await JSZip.loadAsync(buffer);
    const b = await JSZip.loadAsync(out);
    expect(Object.keys(b.files)).toEqual(Object.keys(a.files));
    const changed: string[] = [];
    for (const name of Object.keys(a.files)) {
      if (a.files[name].dir) continue;
      if ((await a.file(name)!.async('base64')) !== (await b.file(name)!.async('base64'))) {
        changed.push(name);
      }
    }
    expect(changed.sort()).toEqual(['xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml']);
  });

  it('nunca sustituye por 0 lo que no sabe interpretar', async () => {
    const { loaded, out } = await repairAll(await fixture());
    expect(loaded.analysis.changes.find((c) => c.id === 'Datos!B3')?.status).toBe('protegida');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(out as ExcelJS.Buffer);
    expect(workbook.getWorksheet('Datos')!.getCell('B3').value).toBe('3-5');
    expect(workbook.getWorksheet('Datos')!.getCell('C2').value).toBe('123');
  });

  it('no cuenta dos veces las celdas combinadas', async () => {
    const { loaded } = await repairAll(await fixture());
    expect(loaded.analysis.changes.filter((c) => c.before === '1.000,50')).toHaveLength(1);
  });

  it('respeta el calendario 1904', async () => {
    const { out } = await repairAll(await fixture(true));
    const xml = await (await JSZip.loadAsync(out)).file('xl/worksheets/sheet1.xml')!.async('string');
    // 25/12/2026 en el sistema 1900 es 46381; en 1904, 1462 menos.
    expect(xml).toMatch(/<c r="D2" s="\d+"><v>44919<\/v>/);
  });

  it('sin conversiones marcadas devuelve el original byte a byte', async () => {
    const buffer = await fixture();
    const loaded = await analyzeFile('x.xlsx', buffer);
    const out = await applyRepairs(loaded, buffer, new Set());
    expect(new Uint8Array(out)).toEqual(new Uint8Array(buffer));
  });

  it('respeta el orden mes/día de una columna estadounidense', async () => {
    const csv = new TextEncoder().encode('Fecha;x\n12/25/2026;a\n03/04/2026;b').buffer as ArrayBuffer;
    const { analysis } = await analyzeFile('us.csv', csv);
    expect(analysis.changes.find((c) => c.address === 'A3')?.value).toBe('2026-03-04T00:00:00.000Z');
  });
});
