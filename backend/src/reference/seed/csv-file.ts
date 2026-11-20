import { parse } from 'csv-parse/sync';

/** Thrown when a file itself can't be used (missing, bad CSV syntax, missing columns). */
export class ReferenceFileError extends Error {}

export interface SkippedRow {
  /** Line number in the CSV file (header is line 1). */
  line: number;
  reasons: string[];
}

export interface CsvRecord {
  line: number;
  /** Trimmed values by lower-cased column name. */
  values: Record<string, string>;
}

/**
 * Parses a reference CSV: UTF-8 (BOM allowed), header row, trimmed values,
 * empty lines ignored. Rejects the file if it isn't valid CSV or a column is missing.
 */
export function readCsv(fileName: string, text: string, columns: readonly string[]): CsvRecord[] {
  let records: { record: Record<string, string>; info: { lines: number } }[];
  try {
    records = parse(text, {
      bom: true,
      columns: (header: string[]) => header.map((h) => h.trim().toLowerCase()),
      skip_empty_lines: true,
      trim: true,
      info: true,
    });
  } catch (err) {
    throw new ReferenceFileError(`${fileName} is not valid CSV: ${(err as Error).message}`);
  }

  const header = records.length
    ? Object.keys(records[0].record)
    : text.replace(/^﻿/, '').split(/\r?\n/, 1)[0].split(',').map((h) => h.trim().toLowerCase());
  const missing = columns.filter((c) => !header.includes(c));
  if (missing.length) throw new ReferenceFileError(`${fileName} is missing column(s): ${missing.join(', ')}`);

  return records.map(({ record, info }) => ({ line: info.lines, values: record }));
}

/** Lowercase letters/digits, words joined by "_" or "-": "new_york", "att-1". */
export const SLUG = /^[a-z0-9]+([_-][a-z0-9]+)*$/;

/**
 * Collects valid rows, skipping bad ones and repeated keys (first one wins).
 * `check` returns the parsed row, or the reasons it's invalid.
 */
export function collectRows<T>(
  records: CsvRecord[],
  check: (values: Record<string, string>, line: number) => { row: T; key: string } | { reasons: string[] },
  keyName: string,
): { rows: T[]; skipped: SkippedRow[] } {
  const rows: T[] = [];
  const skipped: SkippedRow[] = [];
  const firstSeen = new Map<string, number>();
  for (const { line, values } of records) {
    const result = check(values, line);
    if ('reasons' in result) {
      skipped.push({ line, reasons: result.reasons });
      continue;
    }
    const first = firstSeen.get(result.key);
    if (first !== undefined) {
      skipped.push({ line, reasons: [`duplicate ${keyName} ${result.key} (first on line ${first})`] });
      continue;
    }
    firstSeen.set(result.key, line);
    rows.push(result.row);
  }
  return { rows, skipped };
}
