import type { Dataset } from './analyse';
import { analyse, areaGroups } from './analyse';

/** Minimal CSV writer: quotes anything containing a comma, quote or newline. */
export function toCsv(rows: (string | number)[][]): string {
  return rows
    .map((r) =>
      r
        .map((cell) => {
          const t = String(cell ?? '');
          return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
        })
        .join(','),
    )
    .join('\n');
}

export function downloadCsv(filename: string, rows: (string | number)[][]): void {
  // A BOM so Excel opens UTF-8 correctly, which it otherwise will not.
  const blob = new Blob(['﻿' + toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * One long CSV holding every question's table, overall and by area. This is
 * what gets pasted into a report or handed to someone who wants to check a
 * number without opening the tool.
 */
export function exportAllTables(dataset: Dataset, filter?: boolean[], name?: string): void {
  downloadCsv(name || 'observer-form-analysis.csv', allTables(dataset, filter));
}

/**
 * The rows of that table, which is where the per-area figures are checked.
 */
export function allTables(dataset: Dataset, filter?: boolean[]): (string | number)[][] {
  const rows: (string | number)[][] = [
    ['Observer form analysis'],
    ['Generated', new Date().toISOString()],
    ['Reports', filter ? filter.filter(Boolean).length : dataset.table.rows.length],
    [],
    ['Code', 'Question', 'Type', 'Scope', 'Answer', 'Reports', 'Percent'],
  ];

  for (const q of dataset.questions) {
    // Text too: "A.4 Village / Community" and every "If other, please
    // specify" are answers an observer wrote down, and a table of what
    // was written is the one place they can be checked a line at a time.
    // Only the administrative columns are left out.
    if (q.kind === 'meta') continue;
    const b = analyse(dataset, q, filter);
    for (const c of b.total) {
      rows.push([q.code, q.label, q.kind, 'All areas', c.label, c.n, c.pct.toFixed(1)]);
    }
    /*
     * Keyed by the area's name, which is what `byArea` holds.
     *
     * It was `b.byArea[area.code]` over all eight Local Government
     * Areas - "BJL", never a key of anything - so every row of this
     * table read "All areas" and the per-area rows the analyst opens it
     * for were not in the file at all. `areaGroups` is the places the
     * breakdown actually holds, in the order the deck draws them, a
     * file reporting against its own districts included, and it ends
     * with the reports that resolved to no place.
     */
    for (const g of areaGroups(b)) {
      for (const c of g.counts) {
        rows.push([q.code, q.label, q.kind, g.label, c.label, c.n, c.pct.toFixed(1)]);
      }
    }
  }

  return rows;
}
