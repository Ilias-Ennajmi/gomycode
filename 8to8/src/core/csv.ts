type Cell = string | number;

function cell(v: Cell): string {
  if (typeof v === 'number') return String(v);
  // Un texte qui commence comme une formule serait exécuté par Excel : on le désamorce.
  const s = /^[=+\-@]/.test(v) ? `'${v}` : v;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV lisible par Excel en français : séparateur point-virgule, UTF-8 avec BOM. */
export function toCsv(rows: Record<string, Cell>[]): string {
  if (rows.length === 0) return '﻿';
  const heads = Object.keys(rows[0]);
  const lines = [heads.map(cell).join(';'), ...rows.map((r) => heads.map((h) => cell(r[h] ?? '')).join(';'))];
  return `﻿${lines.join('\r\n')}\r\n`;
}
