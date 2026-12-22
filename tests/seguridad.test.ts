import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { analyzeGrid, type GridCell } from '../src/lib/profile';
import { buildReport } from '../src/lib/report';
import { analyzeFile, applyRepairs } from '../src/lib/workbook';
import { LockedRanges, readPart } from '../src/lib/xlsxPackage';

describe('archivos hostiles', () => {
  it('una celda enorme no bloquea el análisis', () => {
    const grid: GridCell[][] = [[{ text: '1' + ' '.repeat(32000) + '1', number: null }]];
    const start = performance.now();
    for (let i = 0; i < 20; i++) analyzeGrid('a', grid);
    expect(performance.now() - start).toBeLessThan(2000);
  });

  it('una celda suelta muy lejos no bloquea el análisis', () => {
    const grid: GridCell[][] = Array.from({ length: 200_000 }, () => []);
    grid[0][16_383] = { text: 'x', number: null };
    grid[199_999][0] = { text: '1,5', number: null };
    const start = performance.now();
    expect(analyzeGrid('a', grid).changes.map((c) => c.address)).toEqual(['A200000']);
    expect(performance.now() - start).toBeLessThan(2000);
  });

  it('protege rangos de cualquier tamaño', () => {
    const locked = new LockedRanges();
    locked.add('A1:B200000', 'matricial');
    expect(locked.has('B199999')).toBe(true);
    expect(locked.has('C1')).toBe(false);
  });

  it('corta la descompresión al superar el tope', async () => {
    const zip = new JSZip();
    zip.file('bomba.xml', 'a'.repeat(2_000_000));
    const loaded = await JSZip.loadAsync(
      await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }),
    );
    await expect(readPart(loaded, 'bomba.xml', 100_000)).rejects.toThrow(/demasiado grande/);
  });

  it('un CSV no puede colar fórmulas en el libro ni en el informe', async () => {
    const csv = 'Nota;Importe\n=HYPERLINK("http://x","y");1,5\n"h,=1+1";-2,5';
    const buffer = new TextEncoder().encode(csv).buffer as ArrayBuffer;
    const loaded = await analyzeFile('x.csv', buffer);
    const out = await applyRepairs(loaded, buffer, new Set());
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(out as ExcelJS.Buffer);
    expect(typeof workbook.worksheets[0].getCell('A2').value).toBe('string');

    const report = buildReport(
      {
        ...loaded.analysis,
        changes: loaded.analysis.changes.map((c) => ({ ...c, header: 'h,=1+1' })),
      },
      new Set(),
    );
    expect(report).toContain('"h,\'=1+1"');
    expect(report).toContain('"-2,5"'); // los negativos no se alteran
  });
});
