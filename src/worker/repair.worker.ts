import {
  analyzeFile,
  applyRepairs,
  repairedFileName,
  reportFileName,
  type LoadedFile,
} from '../lib/workbook';
import { buildReport } from '../lib/report';
import type { Analysis, ProgressInfo } from '../lib/types';

export type WorkerRequest =
  | { type: 'analyze'; fileName: string; buffer: ArrayBuffer }
  | { type: 'apply'; enabledIds: string[] };

export type WorkerResponse =
  | { type: 'progress'; progress: ProgressInfo }
  | { type: 'analysis'; analysis: Analysis }
  | {
      type: 'done';
      buffer: ArrayBuffer;
      fileName: string;
      report: string;
      reportName: string;
    }
  | { type: 'error'; message: string };

let loaded: LoadedFile | null = null;
let originalBuffer: ArrayBuffer | null = null;

const post = (message: WorkerResponse, transfer?: Transferable[]) => {
  (self as DedicatedWorkerGlobalScope).postMessage(message, transfer ?? []);
};

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  try {
    if (request.type === 'analyze') {
      originalBuffer = request.buffer;
      loaded = await analyzeFile(request.fileName, request.buffer, (progress) =>
        post({ type: 'progress', progress }),
      );
      post({ type: 'analysis', analysis: loaded.analysis });
    } else if (request.type === 'apply') {
      if (!loaded || !originalBuffer) {
        throw new Error('Primero hay que analizar un archivo.');
      }
      const enabled = new Set(request.enabledIds);
      const buffer = await applyRepairs(loaded, originalBuffer, enabled, (progress) =>
        post({ type: 'progress', progress }),
      );
      post(
        {
          type: 'done',
          buffer,
          fileName: repairedFileName(loaded.analysis.fileName),
          report: buildReport(loaded.analysis, enabled),
          reportName: reportFileName(loaded.analysis.fileName),
        },
        [buffer],
      );
    }
  } catch (error) {
    // Solo se muestran tal cual los mensajes pensados para el usuario;
    // cualquier error técnico se traduce a una explicación clara.
    const known =
      error instanceof Error &&
      /^(Este|Los|El archivo|No se han|Primero)/.test(error.message);
    post({
      type: 'error',
      message: known
        ? (error as Error).message
        : 'Algo ha fallado al procesar el archivo. Comprueba que es un .xlsx, ' +
          'un .xls de texto tabulado o un CSV/TSV válido, y vuelve a intentarlo.',
    });
  }
};
