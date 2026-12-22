import type { Analysis } from './types';

/** Informe de reparación en CSV (punto y coma, listo para abrir en Excel). */
export function buildReport(analysis: Analysis, enabled: Set<string>): string {
  const escape = (raw: string) => {
    // Evita que Excel ejecute como fórmula un texto venido del archivo.
    const value = /^([=@\t\r]|[+-](?![\d\s.,€$£%]*$))/.test(raw) ? `'${raw}` : raw;
    return /[";\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  };
  const lines = ['Hoja;Celda;Columna;Perfil;Estado;Antes;Después;Motivo'];
  for (const change of analysis.changes) {
    const estado =
      change.status === 'protegida'
        ? 'Protegida (sin tocar)'
        : enabled.has(change.id)
          ? change.status === 'dudosa'
            ? 'Dudosa convertida por el usuario'
            : 'Convertida'
          : 'No convertida (desmarcada)';
    lines.push(
      [
        change.sheet,
        change.address,
        change.header,
        change.profile,
        estado,
        change.before,
        change.status === 'protegida' || !enabled.has(change.id)
          ? change.before
          : change.after,
        change.reason,
      ]
        .map(escape)
        .join(';'),
    );
  }
  return `\ufeff${lines.join('\r\n')}\r\n`;
}
