import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CircleCheck,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Info,
  Layers,
  Lock,
  Moon,
  Percent,
  RotateCcw,
  Search,
  ShieldCheck,
  Sun,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { columnTotals } from './lib/profile';
import { buildReport } from './lib/report';
import { SAMPLE_CSV, SAMPLE_FILE_NAME } from './lib/sample';
import type { Analysis, CellChange, DecisionStatus, ProgressInfo } from './lib/types';
// Páginas informativas en un chunk aparte: la herramienta (portada) no paga
// su peso en la primera carga, que es lo que miden los Core Web Vitals.
const AcercaDe = lazy(() =>
  import('./pages/InfoPages').then((m) => ({ default: m.AcercaDe })),
);
const Privacidad = lazy(() =>
  import('./pages/InfoPages').then((m) => ({ default: m.Privacidad })),
);
const Licencia = lazy(() =>
  import('./pages/InfoPages').then((m) => ({ default: m.Licencia })),
);
import type { WorkerRequest, WorkerResponse } from './worker/repair.worker';

type Phase = 'idle' | 'analyzing' | 'preview' | 'applying' | 'done' | 'error';

interface DoneResult {
  buffer: ArrayBuffer;
  fileName: string;
  report: string;
  reportName: string;
}

const MAX_BYTES = 100 * 1024 * 1024;
const RENDER_LIMIT = 400;

function ThemeToggle() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('excel-repair-text-tema', theme);
    } catch {
      // Sin almacenamiento: el tema vale para esta visita.
    }
  }, [theme]);
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      className="icon-button"
      onClick={() => setTheme(next)}
      aria-label={next === 'light' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
      title={next === 'light' ? 'Tema claro' : 'Tema oscuro'}
    >
      {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}

function Header() {
  return (
    <header className="site-header">
      <a href="/" className="logo" aria-label="Excel Repair Text, inicio">
        <span className="logo-icon">
          <FileSpreadsheet size={22} />
        </span>
        <span>
          Excel <span className="logo-accent">Repair</span> Text
        </span>
      </a>
      <nav className="site-nav" aria-label="Navegación principal">
        <a href="/acerca-de/">Acerca de</a>
        <a href="/privacidad/">Privacidad</a>
        <a href="/licencia/">Licencia</a>
        <ThemeToggle />
      </nav>
    </header>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <nav className="footer-nav" aria-label="Enlaces del pie de página">
        <a href="/acerca-de/">Acerca de</a>
        <a href="https://aitorsanchez.pages.dev/">Blog</a>
        <a href="https://aitorhub.vercel.app/">Aitor Hub</a>
        <a href="https://aitorsanchez.pages.dev/contacto/">Contacto</a>
        <a href="/privacidad/">Privacidad</a>
        <a href="/licencia/">Licencia</a>
      </nav>
      <p className="footer-author">
        Autor: Aitor Sánchez Gutiérrez. © 2026 - Todos los derechos reservados.
      </p>
    </footer>
  );
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const STATUS_LABEL: Record<DecisionStatus, string> = {
  convertir: 'Se convierte',
  protegida: 'Protegida',
  dudosa: 'Dudosa',
};

const PROFILE_LABEL: Record<string, string> = {
  importe: 'Importe',
  cantidad: 'Cantidad',
  porcentaje: 'Porcentaje',
  fecha: 'Fecha',
  identificador: 'Identificador',
  numero: 'Número',
  texto: 'Texto',
};

function formatTotal(value: number): string {
  return new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function Tool() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState<ProgressInfo>({ phase: '', pct: 0 });
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [enabled, setEnabled] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [done, setDone] = useState<DoneResult | null>(null);
  const [dragging, setDragging] = useState(false);
  const [activeSheet, setActiveSheet] = useState('');
  const [filter, setFilter] = useState<'todas' | DecisionStatus>('todas');
  const [search, setSearch] = useState('');
  const workerRef = useRef<Worker | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const getWorker = useCallback((): Worker => {
    if (!workerRef.current) {
      const worker = new Worker(new URL('./worker/repair.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const message = event.data;
        if (message.type === 'progress') {
          setProgress(message.progress);
        } else if (message.type === 'analysis') {
          setAnalysis(message.analysis);
          setEnabled(
            new Set(
              message.analysis.changes
                .filter((c) => c.status === 'convertir')
                .map((c) => c.id),
            ),
          );
          setActiveSheet(message.analysis.sheets[0]?.name ?? '');
          setFilter('todas');
          setSearch('');
          setPhase('preview');
        } else if (message.type === 'done') {
          setDone({
            buffer: message.buffer,
            fileName: message.fileName,
            report: message.report,
            reportName: message.reportName,
          });
          setPhase('done');
        } else if (message.type === 'error') {
          setError(message.message);
          setPhase('error');
        }
      };
      worker.onerror = () => {
        setError(
          'El motor de reparación no ha podido arrancar en este navegador. ' +
            'Prueba con un navegador actualizado (Chrome, Edge, Firefox o Safari recientes).',
        );
        setPhase('error');
      };
      workerRef.current = worker;
    }
    return workerRef.current;
  }, []);

  useEffect(() => () => workerRef.current?.terminate(), []);

  const startAnalysis = useCallback(
    (fileName: string, buffer: ArrayBuffer) => {
      setError('');
      setDone(null);
      setAnalysis(null);
      setProgress({ phase: 'Preparando…', pct: 5 });
      setPhase('analyzing');
      const request: WorkerRequest = { type: 'analyze', fileName, buffer };
      getWorker().postMessage(request, [buffer]);
    },
    [getWorker],
  );

  const handleFile = useCallback(
    async (file: File) => {
      if (file.size > MAX_BYTES) {
        setError(
          'El archivo supera los 100 MB y el navegador podría quedarse sin memoria. ' +
            'Divide el libro en partes o elimina hojas que no necesites reparar.',
        );
        setPhase('error');
        return;
      }
      try {
        startAnalysis(file.name, await file.arrayBuffer());
      } catch {
        setError('No se ha podido leer el archivo. Ciérralo en otros programas y vuelve a intentarlo.');
        setPhase('error');
      }
    },
    [startAnalysis],
  );

  const cancel = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    setPhase('idle');
    setAnalysis(null);
    setDone(null);
  }, []);

  const apply = useCallback(() => {
    setProgress({ phase: 'Aplicando reparaciones…', pct: 10 });
    setPhase('applying');
    const request: WorkerRequest = { type: 'apply', enabledIds: [...enabled] };
    getWorker().postMessage(request);
  }, [enabled, getWorker]);

  const toggle = useCallback((id: string) => {
    setEnabled((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const sheetChanges = useMemo(
    () => analysis?.changes.filter((c) => c.sheet === activeSheet) ?? [],
    [analysis, activeSheet],
  );
  const visibleChanges = useMemo(() => {
    const query = search.trim().toLowerCase();
    return sheetChanges.filter((c) => {
      if (filter !== 'todas' && c.status !== filter) return false;
      if (!query) return true;
      return (
        c.address.toLowerCase().includes(query) ||
        c.header.toLowerCase().includes(query) ||
        c.before.toLowerCase().includes(query) ||
        c.after.toLowerCase().includes(query)
      );
    });
  }, [sheetChanges, filter, search]);

  // Agrupado una sola vez: antes se recorrían todos los cambios por cada columna y pestaña.
  const changesByColumn = useMemo(() => {
    const groups = new Map<string, CellChange[]>();
    for (const change of analysis?.changes ?? []) {
      const key = `${change.sheet}\u0000${change.col}`;
      const group = groups.get(key);
      if (group) group.push(change);
      else groups.set(key, [change]);
    }
    return groups;
  }, [analysis]);
  const changesPerSheet = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of analysis?.changes ?? []) counts.set(c.sheet, (counts.get(c.sheet) ?? 0) + 1);
    return counts;
  }, [analysis]);

  const setVisibleEnabled = useCallback(
    (value: boolean) => {
      setEnabled((prev) => {
        const next = new Set(prev);
        for (const change of visibleChanges) {
          if (change.status === 'protegida') continue;
          if (value) next.add(change.id);
          else next.delete(change.id);
        }
        return next;
      });
    },
    [visibleChanges],
  );

  if (phase === 'analyzing' || phase === 'applying') {
    return (
      <section className="panel progress-panel" aria-live="polite">
        <Wrench size={34} className="panel-icon" />
        <h2>{phase === 'analyzing' ? 'Analizando tu hoja…' : 'Reparando…'}</h2>
        <p className="muted">{progress.phase}</p>
        <div
          className="progress-track"
          role="progressbar"
          aria-valuenow={progress.pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="progress-fill" style={{ width: `${progress.pct}%` }} />
        </div>
        <p className="muted small">
          Todo ocurre en tu navegador: el archivo no sale de este equipo.
        </p>
        <button type="button" className="button ghost" onClick={cancel}>
          <X size={16} /> Cancelar
        </button>
      </section>
    );
  }

  if (phase === 'error') {
    return (
      <section className="panel" role="alert">
        <Info size={34} className="panel-icon" />
        <h2>No se ha podido procesar</h2>
        <p>{error}</p>
        <button type="button" className="button primary" onClick={cancel}>
          <RotateCcw size={16} /> Probar con otro archivo
        </button>
      </section>
    );
  }

  if (phase === 'done' && done && analysis) {
    return (
      <section className="panel">
        <CircleCheck size={40} className="panel-icon success" />
        <h2>Hoja reparada</h2>
        <p>
          Se han aplicado <strong>{enabled.size}</strong> conversiones sobre{' '}
          <strong>{analysis.fileName}</strong>. El archivo original no se ha tocado.
        </p>
        <div className="button-row">
          <button
            type="button"
            className="button primary"
            onClick={() =>
              downloadBlob(
                new Blob([done.buffer], {
                  type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                }),
                done.fileName,
              )
            }
          >
            <Download size={16} /> Descargar {done.fileName}
          </button>
          <button
            type="button"
            className="button ghost"
            onClick={() =>
              downloadBlob(new Blob([done.report], { type: 'text/csv;charset=utf-8' }), done.reportName)
            }
          >
            <FileText size={16} /> Informe de reparación
          </button>
          <button type="button" className="button ghost" onClick={cancel}>
            <RotateCcw size={16} /> Reparar otro archivo
          </button>
        </div>
      </section>
    );
  }

  if (phase === 'preview' && analysis) {
    const sheet = analysis.sheets.find((s) => s.name === activeSheet);
    return (
      <section className="preview">
        <div className="preview-head">
          <div>
            <h2>Vista previa de la reparación</h2>
            <p className="muted">
              <strong>{analysis.fileName}</strong>
              {analysis.sourceKind === 'texto'
                ? ` · texto delimitado (${analysis.encoding}, separador: ${analysis.delimiter})`
                : ` · libro Excel con ${analysis.sheets.length} hoja${analysis.sheets.length === 1 ? '' : 's'}`}
            </p>
          </div>
          <button type="button" className="button ghost" onClick={cancel}>
            <RotateCcw size={16} /> Otro archivo
          </button>
        </div>

        {analysis.warnings.map((warning) => (
          <p key={warning} className="warning">
            <Info size={16} /> {warning}
          </p>
        ))}

        <div className="summary-chips" aria-label="Resumen del análisis">
          <span className="chip chip-convert">
            <Check size={15} /> {analysis.counts.convertir} se convierten
          </span>
          <span className="chip chip-protected">
            <ShieldCheck size={15} /> {analysis.counts.protegida} protegidas
          </span>
          <span className="chip chip-doubtful">
            <Info size={15} /> {analysis.counts.dudosa} dudosas
          </span>
        </div>

        {analysis.changes.length === 0 ? (
          <div className="panel">
            <CircleCheck size={36} className="panel-icon success" />
            <h3>Nada que reparar</h3>
            <p>
              No se han encontrado números ni fechas guardados como texto. Tu hoja ya
              suma como debe.
            </p>
          </div>
        ) : (
          <>
            {analysis.sheets.length > 1 && (
              <div className="sheet-tabs" role="tablist" aria-label="Hojas del libro">
                {analysis.sheets.map((s) => (
                  <button
                    key={s.name}
                    type="button"
                    role="tab"
                    aria-selected={s.name === activeSheet}
                    className={s.name === activeSheet ? 'sheet-tab active' : 'sheet-tab'}
                    onClick={() => setActiveSheet(s.name)}
                  >
                    {s.name}
                    <span className="tab-count">
                      {changesPerSheet.get(s.name) ?? 0}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {sheet && sheet.columns.some((c) => c.textCells > 0 || c.hasNumeric) && (
              <div className="column-cards" aria-label="Perfil de columnas">
                {sheet.columns
                  .filter(
                    (c) =>
                      c.hasNumeric || changesByColumn.has(`${c.sheet}\u0000${c.col}`),
                  )
                  .map((column) => {
                    const own = changesByColumn.get(`${column.sheet}\u0000${column.col}`) ?? [];
                    const totals = columnTotals(column, own, enabled);
                    const showTotals =
                      column.profile !== 'fecha' &&
                      column.profile !== 'identificador' &&
                      (column.hasNumeric ||
                        own.some((c) => c.kind !== 'fecha' && c.status !== 'protegida'));
                    return (
                      <article key={column.col} className="column-card">
                        <header>
                          <strong>{column.header}</strong>
                          <span className={`badge badge-${column.profile}`}>
                            {PROFILE_LABEL[column.profile]}
                          </span>
                        </header>
                        <p className="muted small">
                          Formato detectado: {column.locale}
                          {column.textCells > 0 ? ` · ${column.textCells} celdas de texto` : ''}
                        </p>
                        {showTotals && (
                          <p className="totals">
                            <span>
                              Suma hoy <strong>{formatTotal(totals.before)}</strong>
                            </span>
                            <ArrowRight size={14} />
                            <span>
                              Tras reparar{' '}
                              <strong className="accent">{formatTotal(totals.after)}</strong>
                            </span>
                          </p>
                        )}
                      </article>
                    );
                  })}
              </div>
            )}

            <div className="preview-controls">
              <div className="filter-group" role="group" aria-label="Filtrar por estado">
                {(['todas', 'convertir', 'protegida', 'dudosa'] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={filter === value ? 'filter-button active' : 'filter-button'}
                    onClick={() => setFilter(value)}
                  >
                    {value === 'todas' ? 'Todas' : STATUS_LABEL[value]}
                  </button>
                ))}
              </div>
              <label className="search-box">
                <Search size={16} />
                <input
                  type="search"
                  placeholder="Buscar celda, columna o valor…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <div className="button-row compact">
                <button type="button" className="button ghost small" onClick={() => setVisibleEnabled(true)}>
                  Marcar visibles
                </button>
                <button type="button" className="button ghost small" onClick={() => setVisibleEnabled(false)}>
                  Desmarcar visibles
                </button>
              </div>
            </div>

            <div className="table-wrap">
              <table className="changes-table">
                <thead>
                  <tr>
                    <th scope="col">Aplicar</th>
                    <th scope="col">Celda</th>
                    <th scope="col">Antes (texto)</th>
                    <th scope="col">Después</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Motivo</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleChanges.slice(0, RENDER_LIMIT).map((change) => (
                    <ChangeRow
                      key={change.id}
                      change={change}
                      checked={enabled.has(change.id)}
                      onToggle={() => toggle(change.id)}
                    />
                  ))}
                </tbody>
              </table>
              {visibleChanges.length === 0 && (
                <p className="muted table-empty">Ninguna celda coincide con el filtro.</p>
              )}
              {visibleChanges.length > RENDER_LIMIT && (
                <p className="muted table-empty">
                  Se muestran las primeras {RENDER_LIMIT} de {visibleChanges.length} celdas.
                  Usa el buscador o los filtros para revisar el resto; «Marcar visibles»
                  actúa sobre todas las filtradas.
                </p>
              )}
            </div>

            <div className="action-bar">
              <p>
                <strong>{enabled.size}</strong> conversiones activadas
                {analysis.counts.dudosa > 0
                  ? ' · las dudosas solo se aplican si las marcas tú'
                  : ''}
              </p>
              <div className="button-row">
                <button
                  type="button"
                  className="button ghost"
                  onClick={() =>
                    downloadBlob(
                      new Blob([buildReport(analysis, enabled)], {
                        type: 'text/csv;charset=utf-8',
                      }),
                      analysis.fileName.replace(/\.[^.]+$/, '') + '-informe-reparacion.csv',
                    )
                  }
                >
                  <FileText size={16} /> Informe
                </button>
                <button type="button" className="button primary" onClick={apply}>
                  <Wrench size={16} /> Reparar y descargar .xlsx
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    );
  }

  return (
    <>
      <section className="hero">
        <p className="eyebrow">Reparador inteligente de hojas de cálculo</p>
        <h1>
          Tus números vuelven
          <br />
          a <span className="accent">sumar</span>.
        </h1>
        <p className="hero-sub">
          Excel Repair Text encuentra los números y fechas guardados como texto —el triángulo
          verde, la suma que da cero— y los convierte de verdad, en todas las hojas,
          sin romper estilos ni fórmulas y sin tocar tus códigos.
        </p>
      </section>

      <section
        className={dragging ? 'dropzone dragging' : 'dropzone'}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const file = event.dataTransfer.files[0];
          if (file) void handleFile(file);
        }}
      >
        <Upload size={40} className="dropzone-icon" />
        <h2>Arrastra tu archivo aquí</h2>
        <p className="muted">
          .xlsx · .xls defectuoso de texto tabulado · CSV · TSV — hasta 100 MB
        </p>
        <div className="button-row center">
          <button
            type="button"
            className="button primary"
            onClick={() => fileInputRef.current?.click()}
          >
            <FileSpreadsheet size={16} /> Elegir archivo
          </button>
          <button
            type="button"
            className="button ghost"
            onClick={() =>
              startAnalysis(
                SAMPLE_FILE_NAME,
                new TextEncoder().encode(SAMPLE_CSV).buffer as ArrayBuffer,
              )
            }
          >
            <Eye size={16} /> Probar con un ejemplo
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv,.tsv,.txt"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void handleFile(file);
            event.target.value = '';
          }}
        />
        <p className="privacy-note">
          <Lock size={14} /> Sin registro y sin subir nada: el archivo se procesa en tu
          navegador y no sale de este equipo.
        </p>
      </section>

      <section className="features" aria-label="Qué hace Excel Repair Text">
        <article>
          <Layers size={24} />
          <h3>Todas las hojas, libro intacto</h3>
          <p>
            Solo se tocan las celdas reparadas. Estilos, anchos, celdas combinadas,
            formatos, fórmulas y comentarios se conservan.
          </p>
        </article>
        <article>
          <ShieldCheck size={24} />
          <h3>Identificadores protegidos</h3>
          <p>
            Códigos con ceros iniciales, DNI, IBAN o números de más de 15 dígitos no se
            convierten: perderían ceros o precisión.
          </p>
        </article>
        <article>
          <Percent size={24} />
          <h3>Porcentajes de verdad</h3>
          <p>
            15 % se guarda como 0,15 con formato %, no como 15. Y los negativos
            contables, la moneda y las fechas texto también se entienden.
          </p>
        </article>
        <article>
          <Eye size={24} />
          <h3>Vista previa antes de tocar nada</h3>
          <p>
            Diff celda a celda, totales de columna antes y después, y las celdas
            dudosas marcadas para que decidas tú. Con informe descargable.
          </p>
        </article>
      </section>

      <section className="how">
        <h2>Cómo funciona</h2>
        <ol>
          <li>
            <strong>Sube</strong> tu .xlsx, tu .xls defectuoso o tu CSV. Se detectan la
            codificación, el separador y el formato de cada columna (es-ES o en-US).
          </li>
          <li>
            <strong>Revisa</strong> la vista previa: qué se convierte, qué se protege y
            qué es dudoso. Desmarca lo que no quieras.
          </li>
          <li>
            <strong>Descarga</strong> el .xlsx reparado y, si quieres, el informe con
            cada decisión. Tu archivo original queda intacto.
          </li>
        </ol>
        <p className="muted small">
          Límites honestos: un .xls binario antiguo de verdad y los libros con macros
          (.xlsm) no se procesan, para no perder nada por el camino; guárdalos antes
          como .xlsx. En un .xlsx solo se modifican las celdas reparadas; gráficos,
          imágenes y tablas se conservan.
        </p>
      </section>
    </>
  );
}

function ChangeRow({
  change,
  checked,
  onToggle,
}: {
  change: CellChange;
  checked: boolean;
  onToggle: () => void;
}) {
  const protectedCell = change.status === 'protegida';
  return (
    <tr className={protectedCell ? 'row-protected' : undefined}>
      <td>
        <input
          type="checkbox"
          checked={checked}
          disabled={protectedCell}
          onChange={onToggle}
          aria-label={`Aplicar conversión en ${change.address}`}
        />
      </td>
      <td className="mono">
        {change.address}
        <span className="cell-header">{change.header}</span>
      </td>
      <td className="mono before">{change.before}</td>
      <td className="mono after">
        {protectedCell ? (
          <span className="muted">sin tocar</span>
        ) : (
          <>
            <ArrowRight size={13} className="inline-arrow" /> {change.after}
          </>
        )}
      </td>
      <td>
        <span className={`badge badge-status-${change.status}`}>
          {STATUS_LABEL[change.status]}
        </span>
      </td>
      <td className="reason">{change.reason}</td>
    </tr>
  );
}

export default function App() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  return (
    <div className="app">
      <Header />
      <main>
        <Suspense fallback={null}>
          {path === '/acerca-de' ? (
            <AcercaDe />
          ) : path === '/privacidad' ? (
            <Privacidad />
          ) : path === '/licencia' ? (
            <Licencia />
          ) : (
            <Tool />
          )}
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}
