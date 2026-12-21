import ExcelJS from 'exceljs';
import { decodeText, delimiterName, detectDelimiter, parseDelimited } from './delimited';
import { analyzeGrid, emptyCell, type GridCell } from './profile';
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

function cellToGrid(cell: ExcelJS.Cell): GridCell {
  const value = cell.value;
  if (value === null || value === undefined) return emptyCell;
  if (typeof value === 'number') return { text: null, number: value };
  if (typeof value === 'string') return { text: value, number: null };
  if (value instanceof Date) return emptyCell;
  if (typeof value === 'object') {
    if ('formula' in value || 'sharedFormula' in value) {
      // Las fórmulas no se tocan; su resultado numérico sí cuenta en totales.
      const result = (value as ExcelJS.CellFormulaValue).result;
      return { text: null, number: typeof result === 'number' ? result : null };
    }
    if ('richText' in value) {
      return {
        text: value.richText.map((part) => part.text).join(''),
        number: null,
      };
    }
    if ('text' in value) {
      // Hipervínculo: se deja como está.
      return emptyCell;
    }
  }
  return emptyCell;
}

async function loadWorkbook(buffer: ArrayBuffer): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as ExcelJS.Buffer);
  return workbook;
}

export async function analyzeFile(
  fileName: string,
  buffer: ArrayBuffer,
  onProgress?: ProgressFn,
): Promise<LoadedFile> {
  const bytes = new Uint8Array(buffer);
  const extension = fileName.split('.').pop()?.toLowerCase() ?? '';

  if (startsWith(bytes, OLE_MAGIC)) {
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
    const workbook = await loadWorkbook(buffer);
    const sheets = [];
    const changes: CellChange[] = [];
    const worksheets = workbook.worksheets;
    for (let i = 0; i < worksheets.length; i++) {
      const worksheet = worksheets[i];
      onProgress?.({
        phase: `Analizando la hoja «${worksheet.name}»…`,
        pct: 20 + Math.round((70 * i) / Math.max(worksheets.length, 1)),
      });
      const grid: GridCell[][] = [];
      worksheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
        while (grid.length < rowNumber) grid.push([]);
        const cells: GridCell[] = [];
        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          while (cells.length < colNumber) cells.push(emptyCell);
          cells[colNumber - 1] = cellToGrid(cell);
        });
        grid[rowNumber - 1] = cells;
      });
      const result = analyzeGrid(worksheet.name, grid);
      sheets.push(result.sheet);
      changes.push(...result.changes);
    }
    onProgress?.({ phase: 'Análisis listo', pct: 100 });
    return {
      analysis: {
        fileName,
        sourceKind: 'xlsx',
        sheets,
        changes,
        counts: countChanges(changes),
        warnings:
          worksheets.length === 0 ? ['El libro no contiene hojas legibles.'] : [],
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
  const spread = Math.max(...counts) - Math.min(...counts);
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

  let workbook: ExcelJS.Workbook;
  if (analysis.sourceKind === 'xlsx') {
    onProgress?.({ phase: 'Reabriendo el libro original…', pct: 20 });
    workbook = await loadWorkbook(originalBuffer);
    onProgress?.({ phase: 'Aplicando reparaciones…', pct: 55 });
    for (const change of active) {
      const worksheet = workbook.getWorksheet(change.sheet);
      if (!worksheet) continue;
      const cell = worksheet.getCell(change.address);
      const previousFormat = cell.numFmt;
      cell.value =
        change.kind === 'fecha' ? new Date(change.value as string) : (change.value as number);
      // Se respeta un formato ya puesto (moneda, fecha…); solo se sustituye
      // el formato de texto/general que impedía operar con la celda.
      if (!previousFormat || previousFormat === 'General' || previousFormat === '@') {
        cell.numFmt = change.format;
      }
    }
  } else {
    onProgress?.({ phase: 'Creando el libro reparado…', pct: 40 });
    workbook = buildWorkbookFromGrid(loaded.grid ?? [], active, analysis.fileName);
  }

  onProgress?.({ phase: 'Generando el archivo…', pct: 85 });
  const out = await workbook.xlsx.writeBuffer();
  onProgress?.({ phase: 'Listo', pct: 100 });
  // En el navegador ExcelJS devuelve un Uint8Array, no un ArrayBuffer
  // transferible desde el worker: se copia a un ArrayBuffer propio.
  const bytes = new Uint8Array(out as ArrayBuffer);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer as ArrayBuffer;
}

function buildWorkbookFromGrid(
  grid: string[][],
  active: CellChange[],
  fileName: string,
): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Excel Repair Text';
  const base = fileName.replace(/\.[^.]+$/, '').replace(/[\\/?*[\]:]/g, ' ').trim();
  const worksheet = workbook.addWorksheet((base || 'Datos').slice(0, 31));
  const byAddress = new Map(active.map((c) => [c.address, c]));

  grid.forEach((row, r) => {
    row.forEach((text, c) => {
      if (text === '') return;
      const cell = worksheet.getCell(r + 1, c + 1);
      const change = byAddress.get(cell.address);
      if (change) {
        cell.value =
          change.kind === 'fecha'
            ? new Date(change.value as string)
            : (change.value as number);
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
