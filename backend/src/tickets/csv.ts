/**
 * CSV writer (RFC 4180) for the passenger export (FLT-29).
 *  - fields containing a comma, quote or line break are quoted, quotes doubled
 *  - fields starting with = + - @ (or tab/CR) get a leading ' so spreadsheet apps
 *    don't run them as formulas (CSV injection, OWASP)
 *  - CRLF line endings; UTF-8 byte-order mark so Excel shows Arabic/accents correctly
 */
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvField(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (FORMULA_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  const lines = [header, ...rows].map((row) => row.map(csvField).join(','));
  return '﻿' + lines.join('\r\n') + '\r\n';
}
