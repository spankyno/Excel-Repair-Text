/**
 * Lectura y edición quirúrgica de un .xlsx.
 *
 * No se reconstruye el libro: se abre el ZIP, se reescriben únicamente las
 * celdas reparadas (más el estilo que necesiten) y el resto de partes
 * (gráficos, imágenes, tablas, tablas dinámicas, validaciones, formatos
 * condicionales…) se conserva con su contenido original.
 */
import JSZip from 'jszip';
import { emptyCell, type GridCell } from './profile';
import type { CellChange, ValueKind } from './types';

export interface SheetRef {
  name: string;
  path: string;
}

export interface XlsxPackage {
  zip: JSZip;
  workbookPath: string;
  stylesPath: string | null;
  sheets: SheetRef[];
  sharedStrings: string[];
  /** Código de formato de cada estilo de celda (índice = atributo s). */
  cellFormats: string[];
  date1904: boolean;
}

export interface SheetData {
  grid: GridCell[][];
  /** Rangos que no se pueden convertir sin dañar el libro. */
  locked: LockedRanges;
  hasFormulas: boolean;
  isProtected: boolean;
}

const ATTRS = String.raw`((?:[^>"']|"[^"]*"|'[^']*')*?)`;

const BUILTIN_FORMATS: Record<number, string> = {
  0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%',
  11: '0.00E+00', 14: 'mm-dd-yy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy',
  18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss',
  22: 'm/d/yy h:mm', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mmss.0', 49: '@',
};

export function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e: string) => {
    if (e[0] === '#') {
      return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
    }
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e] as string;
  });
}

const escapeXml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const attrPatterns = new Map<string, RegExp>();

function attr(attrs: string, name: string): string | null {
  let pattern = attrPatterns.get(name);
  if (!pattern) {
    pattern = new RegExp(`(?:^|\\s)${name}\\s*=\\s*("([^"]*)"|'([^']*)')`);
    attrPatterns.set(name, pattern);
  }
  const m = attrs.match(pattern);
  return m ? decodeXml(m[2] ?? m[3]) : null;
}

function setAttr(attrs: string, name: string, value: string | null): string {
  const clean = attrs.replace(new RegExp(`\\s${name}\\s*=\\s*("[^"]*"|'[^']*')`), '');
  return value === null ? clean : `${clean} ${name}="${escapeXml(value)}"`;
}

/** Todos los elementos con ese nombre local, con o sin prefijo de espacio de nombres. */
function elements(xml: string, name: string) {
  const re = new RegExp(
    `<((?:[\\w.-]+:)?)${name}(?=[\\s/>])${ATTRS}(?:/>|>([\\s\\S]*?)</\\1${name}>)`,
    'g',
  );
  return [...xml.matchAll(re)].map((m) => ({
    full: m[0],
    index: m.index,
    prefix: m[1],
    attrs: m[2],
    inner: m[3] ?? '',
  }));
}

/** Texto de una cadena (normal o enriquecida), sin las guías fonéticas. */
function stringText(inner: string): string {
  const withoutPhonetic = inner.replace(/<((?:[\w.-]+:)?)rPh\b[\s\S]*?<\/\1rPh>/g, '');
  return elements(withoutPhonetic, 't')
    .map((t) => decodeXml(t.inner))
    .join('')
    .replace(/_x([0-9a-fA-F]{4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}

function resolvePath(fromPart: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = fromPart.split('/').slice(0, -1);
  for (const piece of target.split('/')) {
    if (piece === '..') parts.pop();
    else if (piece !== '.') parts.push(piece);
  }
  return parts.join('/');
}

/** Tope por parte descomprimida: un .xlsx pequeño puede expandirse a gigabytes. */
export const MAX_PART_BYTES = 300 * 1024 * 1024;

export function readPart(zip: JSZip, path: string, limit = MAX_PART_BYTES): Promise<string | null> {
  const file = zip.file(path);
  if (!file) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    // ignoreBOM: la parte se reescribe tal como estaba.
    const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
    const chunks: string[] = [];
    let size = 0;
    // internalStream existe en JSZip, pero no figura en sus tipos.
    const stream = (file as unknown as { internalStream(type: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array> })
      .internalStream('uint8array');
    stream
      .on('data', (chunk) => {
        size += chunk.length;
        if (size > limit) {
          stream.pause();
          chunks.length = 0;
          reject(new Error('Este libro es demasiado grande al descomprimirlo; no se ha procesado.'));
          return;
        }
        chunks.push(decoder.decode(chunk, { stream: true }));
      })
      .on('error', reject)
      .on('end', () => resolve(chunks.join('') + decoder.decode()))
      .resume();
  });
}

async function relationships(zip: JSZip, part: string) {
  const cut = part.lastIndexOf('/') + 1;
  const xml = await readPart(zip, `${part.slice(0, cut)}_rels/${part.slice(cut)}.rels`);
  return elements(xml ?? '', 'Relationship')
    .filter((r) => attr(r.attrs, 'TargetMode') !== 'External')
    .map((r) => ({
      id: attr(r.attrs, 'Id') ?? '',
      type: (attr(r.attrs, 'Type') ?? '').split('/').pop() ?? '',
      path: resolvePath(part, attr(r.attrs, 'Target') ?? ''),
    }));
}

function formatTable(styles: string): Map<number, string> {
  const table = new Map(Object.entries(BUILTIN_FORMATS).map(([k, v]) => [Number(k), v]));
  for (const f of elements(styles, 'numFmt')) {
    table.set(Number(attr(f.attrs, 'numFmtId')), attr(f.attrs, 'formatCode') ?? '');
  }
  return table;
}

export async function openPackage(buffer: ArrayBuffer): Promise<XlsxPackage> {
  const zip = await JSZip.loadAsync(buffer);
  const root = await relationships(zip, '');
  const workbookPath = root.find((r) => r.type === 'officeDocument')?.path ?? 'xl/workbook.xml';
  const workbook = await readPart(zip, workbookPath);
  if (!workbook) throw new Error('Este archivo ZIP no es un libro de Excel válido.');

  const rels = await relationships(zip, workbookPath);
  const sheets: SheetRef[] = [];
  for (const sheet of elements(workbook, 'sheet')) {
    const id = sheet.attrs.match(/\s[\w.-]+:id\s*=\s*["']([^"']+)["']/)?.[1];
    const rel = rels.find((r) => r.id === id);
    // Dos hojas no pueden compartir parte: evita procesarla miles de veces.
    if (rel?.type === 'worksheet' && !sheets.some((x) => x.path === rel.path)) sheets.push({ name: attr(sheet.attrs, 'name') ?? '', path: rel.path });
  }

  const sharedPath = rels.find((r) => r.type === 'sharedStrings')?.path;
  const shared = sharedPath ? await readPart(zip, sharedPath) : null;
  const stylesPath = rels.find((r) => r.type === 'styles')?.path ?? null;
  const styles = (stylesPath ? await readPart(zip, stylesPath) : null) ?? '';
  const formats = formatTable(styles);
  const cellXfs = elements(styles, 'cellXfs')[0]?.inner ?? '';

  return {
    zip,
    workbookPath,
    stylesPath,
    sheets,
    sharedStrings: elements(shared ?? '', 'si').map((si) => stringText(si.inner)),
    cellFormats: elements(cellXfs, 'xf').map(
      (xf) => formats.get(Number(attr(xf.attrs, 'numFmtId') ?? 0)) ?? 'General',
    ),
    date1904: elements(workbook, 'workbookPr').some((p) =>
      ['1', 'true'].includes(attr(p.attrs, 'date1904') ?? ''),
    ),
  };
}

interface RawCell {
  ref: string;
  row: number;
  col: number;
  prefix: string;
  attrs: string;
  inner: string;
  start: number;
  end: number;
}

function parseRef(ref: string): { row: number; col: number } {
  const m = ref.match(/^\$?([A-Z]+)\$?(\d+)$/);
  if (!m) return { row: 0, col: 0 };
  let col = 0;
  for (const ch of m[1]) col = col * 26 + ch.charCodeAt(0) - 64;
  return { row: Number(m[2]), col };
}

function toRef(row: number, col: number): string {
  let letters = '';
  for (let n = col; n > 0; n = Math.floor((n - 1) / 26)) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  }
  return `${letters}${row}`;
}

/** Recorre las celdas en orden. El atributo r es opcional en el estándar. */
function* cellsOf(xml: string): Generator<RawCell> {
  const re = new RegExp(`<((?:[\\w.-]+:)?)(row|c)(?=[\\s/>])${ATTRS}(/?)>`, 'g');
  let row = 0;
  let col = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const [full, prefix, name, attrs, selfClosing] = m;
    if (name === 'row') {
      row = Number(attr(attrs, 'r') ?? row + 1);
      col = 0;
      continue;
    }
    const explicit = attr(attrs, 'r');
    col = explicit ? parseRef(explicit).col : col + 1;
    let end = m.index + full.length;
    let inner = '';
    if (!selfClosing) {
      const close = `</${prefix}c>`;
      const at = xml.indexOf(close, end);
      if (at < 0) throw new Error('Este libro tiene una hoja con XML dañado; no se ha modificado nada.');
      inner = xml.slice(end, at);
      end = at + close.length;
      re.lastIndex = end;
    }
    yield { ref: explicit ?? toRef(row, col), row, col, prefix, attrs, inner, start: m.index, end };
  }
}

export function isDateFormat(code: string): boolean {
  return /[dmyhs]/i.test(code.replace(/"[^"]*"|\\.|\[\$[^\]]*\]|\[(?!h|m|s)[^\]]*\]|General/gi, ''));
}

/**
 * Se guardan los límites de cada rango, no sus celdas: así ninguno queda sin
 * proteger por grande que sea, ni agota la memoria.
 */
export class LockedRanges {
  private ranges: { top: number; left: number; bottom: number; right: number; reason: string }[] = [];

  add(range: string, reason: string): void {
    const [a, b = a] = range.split(':');
    const from = parseRef(a);
    const to = parseRef(b);
    this.ranges.push({ top: from.row, left: from.col, bottom: to.row, right: to.col, reason });
  }

  get(address: string): string | undefined {
    const { row, col } = parseRef(address);
    return this.ranges.find(
      (r) => row >= r.top && row <= r.bottom && col >= r.left && col <= r.right,
    )?.reason;
  }

  has(address: string): boolean {
    return this.get(address) !== undefined;
  }
}

export async function readSheet(pkg: XlsxPackage, sheet: SheetRef): Promise<SheetData> {
  const xml = await readPart(pkg.zip, sheet.path);
  if (xml === null) throw new Error(`No se han encontrado los datos de la hoja «${sheet.name}».`);
  const grid: GridCell[][] = [];
  const locked = new LockedRanges();
  let hasFormulas = false;

  // Cabeceras y totales de tablas: Excel exige que sigan siendo texto.
  for (const rel of await relationships(pkg.zip, sheet.path)) {
    if (rel.type !== 'table') continue;
    const table = elements((await readPart(pkg.zip, rel.path)) ?? '', 'table')[0];
    const ref = table && attr(table.attrs, 'ref');
    if (!ref) continue;
    const [a, b = a] = ref.split(':');
    const from = parseRef(a);
    const to = parseRef(b);
    const reason = 'Cabecera o fila de totales de una tabla de Excel: cambiarla dañaría la tabla.';
    const headers = Math.min(Number(attr(table.attrs, 'headerRowCount') ?? 1), 1);
    const totals = Math.min(Number(attr(table.attrs, 'totalsRowCount') ?? 0), 1);
    for (let i = 0; i < headers; i++) {
      locked.add(`${toRef(from.row + i, from.col)}:${toRef(from.row + i, to.col)}`, reason);
    }
    for (let i = 0; i < totals; i++) {
      locked.add(`${toRef(to.row - i, from.col)}:${toRef(to.row - i, to.col)}`, reason);
    }
  }

  const links = new Set(elements(xml, 'hyperlink').map((h) => (attr(h.attrs, 'ref') ?? '').split(':')[0]));

  for (const cell of cellsOf(xml)) {
    const type = attr(cell.attrs, 't') ?? 'n';
    const formula = cell.inner.includes('f') ? elements(cell.inner, 'f')[0] : undefined;
    const value = elements(cell.inner, 'v')[0]?.inner;
    let content: GridCell = emptyCell;
    if (formula) {
      hasFormulas = true;
      const ref = attr(formula.attrs, 'ref');
      const kind = attr(formula.attrs, 't');
      if (ref && (kind === 'array' || kind === 'dataTable')) {
        locked.add(ref, 'Forma parte de una fórmula matricial.');
      }
      if (type === 'n' && value) content = { text: null, number: Number(value) };
    } else if (links.has(cell.ref)) {
      content = emptyCell;
    } else if (type === 's' && value !== undefined) {
      content = { text: pkg.sharedStrings[Number(value)] ?? null, number: null };
    } else if (type === 'inlineStr') {
      content = { text: stringText(cell.inner), number: null };
    } else if (type === 'str' && value !== undefined) {
      content = { text: decodeXml(value), number: null };
    } else if (type === 'n' && value) {
      const format = pkg.cellFormats[Number(attr(cell.attrs, 's') ?? 0)] ?? 'General';
      if (!isDateFormat(format)) content = { text: null, number: Number(value) };
    }
    if (content === emptyCell || cell.row < 1 || cell.col < 1) continue;
    if (cell.row > 1_048_576 || cell.col > 16_384) {
      throw new Error('Este libro tiene celdas fuera de los límites de Excel; no se ha procesado.');
    }
    while (grid.length < cell.row) grid.push([]);
    // Fila dispersa: no se rellenan los huecos.
    grid[cell.row - 1][cell.col - 1] = content;
  }

  return {
    grid,
    locked,
    hasFormulas,
    isProtected: elements(xml, 'sheetProtection').length > 0,
  };
}

/** ¿El formato que ya tiene la celda muestra bien el nuevo tipo de valor? */
function keepsFormat(current: string, kind: ValueKind): boolean {
  if (!current || current === 'General' || current === '@') return false;
  if (kind === 'fecha') return isDateFormat(current);
  if (isDateFormat(current)) return false;
  return kind === 'porcentaje' ? current.includes('%') : !current.includes('%');
}

/** Añade a styles.xml las copias de estilo necesarias (solo cambia el formato numérico). */
function styleEditor(pkg: XlsxPackage, original: string) {
  const cellXfs = elements(original, 'cellXfs')[0];
  if (!cellXfs) throw new Error('Este libro no tiene una tabla de estilos reconocible; no se ha modificado nada.');
  const p = cellXfs.prefix;
  const xfs = elements(cellXfs.inner, 'xf').map((x) => x.full);
  const originalCount = xfs.length;
  const formats = formatTable(original);
  const newFormats: string[] = [];
  const cache = new Map<string, number>();
  let nextId = Math.max(163, ...formats.keys()) + 1;

  const formatId = (code: string): number => {
    for (const [id, existing] of formats) if (existing === code) return id;
    const id = nextId++;
    formats.set(id, code);
    newFormats.push(`<${p}numFmt numFmtId="${id}" formatCode="${escapeXml(code)}"/>`);
    return id;
  };

  return {
    styleFor(base: number, code: string): number {
      const key = `${base}|${code}`;
      let index = cache.get(key);
      if (index === undefined) {
        const source = xfs[base] ?? `<${p}xf/>`;
        const clone = source.replace(new RegExp(`^<${p}xf${ATTRS}(/?)>`), (_, attrs: string, slash: string) => {
          let next = setAttr(attrs, 'numFmtId', String(formatId(code)));
          next = setAttr(next, 'applyNumberFormat', '1');
          next = setAttr(next, 'quotePrefix', null);
          return `<${p}xf${next}${slash}>`;
        });
        index = xfs.push(clone) - 1;
        cache.set(key, index);
      }
      return index;
    },
    result(): string {
      if (xfs.length === originalCount) return original;
      const added = xfs.slice(originalCount).join('');
      const open = cellXfs.full.slice(0, cellXfs.full.indexOf('>') + 1);
      const block = `${open.replace(/\scount="\d+"/, ` count="${xfs.length}"`)}${cellXfs.inner}${added}</${p}cellXfs>`;
      let out = original.replace(cellXfs.full, () => block);
      if (newFormats.length === 0) return out;
      const numFmts = elements(out, 'numFmts')[0];
      const all = (numFmts?.inner ?? '') + newFormats.join('');
      const tag = `<${p}numFmts count="${elements(all, 'numFmt').length}">${all}</${p}numFmts>`;
      out = numFmts
        ? out.replace(numFmts.full, () => tag)
        : out.replace(new RegExp(`<${p}styleSheet${ATTRS}>`), (open) => open + tag);
      return out;
    },
  };
}

/** Pide a Excel que recalcule al abrir: los resultados guardados quedan anticuados. */
function forceRecalc(workbook: string): string {
  const calc = elements(workbook, 'calcPr')[0];
  if (calc) {
    const attrs = setAttr(calc.attrs, 'fullCalcOnLoad', '1');
    return workbook.replace(calc.full, () => `<${calc.prefix}calcPr${attrs}/>`);
  }
  for (const name of ['definedNames', 'externalReferences', 'functionGroups', 'sheets']) {
    const el = elements(workbook, name)[0];
    if (el) {
      return workbook.replace(el.full, () => `${el.full}<${el.prefix}calcPr fullCalcOnLoad="1"/>`);
    }
  }
  return workbook;
}

export function excelValue(change: CellChange, date1904: boolean): number {
  if (change.kind !== 'fecha') return change.value as number;
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  return (Date.parse(change.value as string) - epoch) / 86_400_000;
}

export async function patchPackage(
  buffer: ArrayBuffer,
  changes: CellChange[],
): Promise<Uint8Array> {
  const pkg = await openPackage(buffer);
  if (!pkg.stylesPath) throw new Error('Este libro no tiene estilos; no se ha modificado nada.');
  const originalStyles = (await readPart(pkg.zip, pkg.stylesPath)) ?? '';
  const styles = styleEditor(pkg, originalStyles);

  const write = (path: string, content: string) =>
    pkg.zip.file(path, content, { createFolders: false, date: pkg.zip.file(path)?.date });

  let applied = 0;
  let hasFormulas = false;
  for (const sheet of pkg.sheets) {
    const pending = new Map(changes.filter((c) => c.sheet === sheet.name).map((c) => [c.address, c]));
    const xml = (await readPart(pkg.zip, sheet.path)) ?? '';
    if (/<(?:[\w.-]+:)?f[\s/>]/.test(xml)) hasFormulas = true;
    if (pending.size === 0) continue;

    const chunks: string[] = [];
    let last = 0;
    for (const cell of cellsOf(xml)) {
      const change = pending.get(cell.ref);
      if (!change || elements(cell.inner, 'f').length > 0) continue;
      const base = Number(attr(cell.attrs, 's') ?? 0);
      const current = pkg.cellFormats[base] ?? 'General';
      const style = keepsFormat(current, change.kind) ? base : styles.styleFor(base, change.format);
      let attrs = setAttr(cell.attrs, 't', null);
      attrs = setAttr(attrs, 's', String(style));
      if (attr(attrs, 'r') === null) attrs = ` r="${cell.ref}"${attrs}`;
      const p = cell.prefix;
      chunks.push(
        xml.slice(last, cell.start),
        `<${p}c${attrs}><${p}v>${excelValue(change, pkg.date1904)}</${p}v></${p}c>`,
      );
      last = cell.end;
      applied++;
    }
    chunks.push(xml.slice(last));
    write(sheet.path, chunks.join(''));
  }

  // Todo o nada: nunca se entrega un libro reparado a medias.
  if (applied !== changes.length) {
    throw new Error('No se han podido localizar todas las celdas a reparar; no se ha generado ningún archivo.');
  }

  const nextStyles = styles.result();
  if (nextStyles !== originalStyles) write(pkg.stylesPath, nextStyles);
  if (hasFormulas) {
    write(pkg.workbookPath, forceRecalc((await readPart(pkg.zip, pkg.workbookPath)) ?? ''));
  }
  return pkg.zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
