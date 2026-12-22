import type ExcelJS from 'exceljs';
import { decodeText, delimiterName, detectDelimiter, parseDelimited } from './delimited';
import { analyzeGrid, type GridCell } from './profile';
import { excelValue, openPackage, patchPackage, readSheet } from './xlsxPackage';
import type { Analysis, CellChange, ProgressFn } from './types';

export interface LoadedFile {
  analysis: Analysis;
  /** Rejilla de texto cuando la entrada es CSV/TSV/.xls defectuoso. */
  grid?: string[][];
}

const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0];
const ZIP_MAGIC = [0x50, 0x4b];

function startsWith(bytes: Uint8Array, magic: number[]): boolean {
  return magic.every((b, i) => bytes[i] === b);
}

export function repairedFileName(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '') || 'hoja';
  return `${base}-reparado.xlsx`;
}

export function reportFileName(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '') || 'hoja';
  return `${base}-informe-reparacion.csv`;
}

export async function analyzeFile(
  fileName: string,
  buffer: ArrayBuffer,
  onProgress?: ProgressFn,
): Promise<LoadedFile> {
  const bytes = new Uint8Array(buffer);
  const extension = fileName.split('.').pop()?.toLowerCase() ?? '';

  if (startsWith(bytes, OLE_MAGIC)) {
    if (extension === 'xlsx') {
      throw new Error('Este libro está cifrado con contraseña. Quítala en Excel (Archivo → Información) y vuelve a traerlo.');
    }
    throw new Error(
      'Este .xls es un Excel binario antiguo de verdad, no texto disfrazado. ' +
        'Ábrelo en Excel o LibreOffice y guárdalo como .xlsx; luego vuelve a traerlo aquí.',
    );
  }
  if (extension === 'xlsm' || extension === 'xlsb') {
    throw new Error(
      'Los libros con macros (.xlsm/.xlsb) no se procesan para no perder las macros. ' +
        'Guarda una copia como .xlsx y trae esa.',
    );
  }

  if (startsWith(bytes, ZIP_MAGIC)) {
    onProgress?.({ phase: 'Leyendo el libro…', pct: 15 });
    const pkg = await openPackage(buffer);
    const sheets = [];
    const changes: CellChange[] = [];
    let hasFormulas = false;
    const protectedSheets: string[] = [];
    for (let i = 0; i < pkg.sheets.length; i++) {
      const ref = pkg.sheets[i];
      onProgress?.({
        phase: `Analizando la hoja «${ref.name}»…`,
        pct: 20 + Math.round((70 * i) / pkg.sheets.length),
      });
      const data = await readSheet(pkg, ref);
      hasFormulas ||= data.hasFormulas;
      if (data.isProtected) protectedSheets.push(ref.name);
      const result = analyzeGrid(ref.name, data.grid, { date1904: pkg.date1904 });
      sheets.push(result.sheet);
      for (const change of result.changes) {
        const reason = data.locked.get(change.address);
        changes.push(reason ? { ...change, status: 'protegida', after: change.before, reason } : change);
      }
    }
    const warnings: string[] = [];
    if (pkg.sheets.length === 0) warnings.push('El libro no contiene hojas legibles.');
    if (protectedSheets.length > 0) {
      warnings.push(`Hay hojas protegidas (${protectedSheets.join(', ')}): sus celdas también se repararán.`);
    }
    if (hasFormulas && changes.some((c) => c.status !== 'protegida')) {
      warnings.push(
        'El libro tiene fórmulas. Se recalcularán al abrirlo en Excel; revisa las búsquedas ' +
          '(BUSCARV, COINCIDIR…) o recuentos que dependan de que un dato sea texto.',
      );
    }
    onProgress?.({ phase: 'Análisis listo', pct: 100 });
    return {
      analysis: {
        fileName,
        sourceKind: 'xlsx',
        sheets,
        changes,
        counts: countChanges(changes),
        warnings,
      },
    };
  }

  // Texto delimitado: CSV, TSV o el .xls defectuoso de texto tabulado.
  onProgress?.({ phase: 'Detectando codificación y separador…', pct: 20 });
  const { text, encoding } = decodeText(buffer);
  if (!text.trim()) throw new Error('El archivo está vacío o no contiene texto legible.');
  const delimiter = detectDelimiter(text);
  const grid = parseDelimited(text, delimiter);
  if (grid.length === 0) throw new Error('No se han encontrado filas en el archivo.');
  if (grid.length > 1_048_576 || grid.some((row) => row.length > 16_384)) {
    throw new Error('El archivo supera el tamaño máximo de una hoja de Excel; se perderían datos.');
  }
  if (grid.some((row) => row.some((cell) => cell.length > 32_767))) {
    throw new Error('El archivo tiene una celda de más de 32.767 caracteres, que Excel no admite.');
  }
  onProgress?.({ phase: 'Analizando columnas…', pct: 60 });
  const gridCells: GridCell[][] = grid.map((row) =>
    row.map((cell) => ({ text: cell === '' ? null : cell, number: null })),
  );
  const { sheet, changes } = analyzeGrid('Datos', gridCells);
  onProgress?.({ phase: 'Análisis listo', pct: 100 });
  return {
    grid,
    analysis: {
      fileName,
      sourceKind: 'texto',
      encoding,
      delimiter: delimiterName(delimiter),
      sheets: [sheet],
      changes,
      counts: countChanges(changes),
      warnings: [
        ...(extension === 'xls'
          ? [
              'Este .xls no era un Excel de verdad: es texto tabulado disfrazado. ' +
                'Se convertirá a un .xlsx auténtico con los valores ya reparados.',
            ]
          : []),
        ...irregularColumnsWarning(grid),
      ],
    },
  };
}

/**
 * Informe maquetado con tabuladores: las filas no comparten número de
 * columnas. No es un error, pero conviene revisar la vista previa con ojo
 * porque las cabeceras pueden no alinearse con los datos.
 */
function irregularColumnsWarning(grid: string[][]): string[] {
  const counts = grid
    .filter((row) => row.some((cell) => cell.trim() !== ''))
    .map((row) => row.length);
  if (counts.length === 0) return [];
  const distinct = new Set(counts);
  // Sin «...counts»: con cientos de miles de filas desbordaría la pila.
  const spread = counts.reduce((a, b) => Math.max(a, b)) - counts.reduce((a, b) => Math.min(a, b));
  if (distinct.size >= 4 && spread >= 4) {
    return [
      'Las filas no tienen todas el mismo número de columnas: parece un informe ' +
        'maquetado con tabuladores. Revisa la vista previa antes de aplicar, ' +
        'sobre todo que cada importe cae en su columna.',
    ];
  }
  return [];
}

function countChanges(changes: CellChange[]): Analysis['counts'] {
  return {
    convertir: changes.filter((c) => c.status === 'convertir').length,
    protegida: changes.filter((c) => c.status === 'protegida').length,
    dudosa: changes.filter((c) => c.status === 'dudosa').length,
  };
}

/**
 * Aplica las conversiones activadas y devuelve el .xlsx reparado.
 * En un .xlsx solo se tocan las celdas reparadas: el resto del libro
 * (estilos, anchos, combinadas, fórmulas, comentarios) se conserva.
 */
export async function applyRepairs(
  loaded: LoadedFile,
  originalBuffer: ArrayBuffer,
  enabled: Set<string>,
  onProgress?: ProgressFn,
): Promise<ArrayBuffer> {
  const { analysis } = loaded;
  const active = analysis.changes.filter(
    (c) => c.status !== 'protegida' && enabled.has(c.id),
  );

  let bytes: Uint8Array;
  if (analysis.sourceKind === 'xlsx') {
    onProgress?.({ phase: 'Aplicando reparaciones…', pct: 40 });
    // Sin nada que cambiar se devuelve el original, byte a byte.
    bytes =
      active.length === 0
        ? new Uint8Array(originalBuffer)
        : await patchPackage(originalBuffer, active);
  } else {
    onProgress?.({ phase: 'Creando el libro reparado…', pct: 40 });
    const workbook = await buildWorkbookFromGrid(loaded.grid ?? [], active, analysis.fileName);
    onProgress?.({ phase: 'Generando el archivo…', pct: 85 });
    bytes = new Uint8Array((await workbook.xlsx.writeBuffer()) as ArrayBuffer);
  }

  onProgress?.({ phase: 'Listo', pct: 100 });
  // Se copia a un ArrayBuffer propio para poder transferirlo desde el worker.
  return new Uint8Array(bytes).buffer as ArrayBuffer;
}

async function buildWorkbookFromGrid(
  grid: string[][],
  active: CellChange[],
  fileName: string,
): Promise<ExcelJS.Workbook> {
  // Solo hace falta para entradas de texto: no se carga al reparar un .xlsx.
  const { default: Excel } = await import('exceljs');
  const workbook = new Excel.Workbook();
  workbook.creator = 'Excel Repair Text';
  const base = fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[\\/?*[\]:]/g, ' ')
    .slice(0, 31)
    .replace(/^['\s]+|['\s]+$/g, '');
  // «History» es un nombre de hoja reservado por Excel.
  const worksheet = workbook.addWorksheet(!base || /^history$/i.test(base) ? 'Datos' : base);
  const byAddress = new Map(active.map((c) => [c.address, c]));

  grid.forEach((row, r) => {
    row.forEach((text, c) => {
      if (text === '') return;
      const cell = worksheet.getCell(r + 1, c + 1);
      const change = byAddress.get(cell.address);
      if (change) {
        cell.value = excelValue(change, false);
        cell.numFmt = change.format;
      } else {
        cell.value = text;
      }
    });
  });

  // Cabecera en negrita, panel congelado y anchos razonables.
  const colCount = grid.reduce((max, row) => Math.max(max, row.length), 0);
  for (let c = 1; c <= colCount; c++) {
    const header = worksheet.getCell(1, c);
    if (header.value !== null && header.value !== undefined) {
      header.font = { bold: true };
    }
    let width = 10;
    for (const row of grid.slice(0, 200)) {
      width = Math.max(width, Math.min((row[c - 1] ?? '').length + 2, 42));
    }
    worksheet.getColumn(c).width = width;
  }
  worksheet.views = [{ state: 'frozen', ySplit: 1 }];
  if (colCount > 0 && grid.length > 1) {
    worksheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: grid.length, column: colCount },
    };
  }
  return workbook;
}
