import 'server-only';

type Cell = string | number | boolean | null | undefined;

function esc(v: Cell) {
  if (v == null) return '';
  let s = String(v);
  // Stop spreadsheet formulas being run from data someone typed (e.g. "=HYPERLINK(...)").
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** A CSV file that opens cleanly in Excel and Google Sheets (UTF-8 with BOM so ₦ and accents show). */
export function csvResponse(filename: string, header: string[], rows: Cell[][]) {
  const body = '﻿' + [header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n';
  const safe = filename.replace(/[^\w.\- ]+/g, '').replace(/\s+/g, '-');
  return new Response(body, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${safe}"`,
      'cache-control': 'no-store',
    },
  });
}

/** Naira amount as a plain number for spreadsheets (kobo → naira). */
export const nairaNumber = (kobo: number | null | undefined) => (kobo == null ? '' : (kobo / 100).toFixed(2));
