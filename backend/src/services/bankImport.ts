import { parse } from 'csv-parse/sync';
import * as XLSX from 'xlsx';
import crypto from 'crypto';

/**
 * Reads a bank statement export (CSV or Excel) into plain transactions.
 *
 * South African banks each export differently, so this looks for a header
 * row rather than assuming fixed columns:
 *   - a date column ("Date", "Transaction Date", "Posting Date")
 *   - a description column ("Description", "Details", "Narrative", "Reference")
 *   - either one signed "Amount" column, or separate money-in / money-out
 *     columns ("Money In"/"Money Out", "Credit"/"Debit", "Deposits"/"Withdrawals")
 * It also understands Standard Bank's older header-less CSV, where each
 * transaction line starts with "HIST" followed by a yyyymmdd date.
 *
 * Nothing here is bank-specific beyond that, so an unusual export may need
 * a small tweak to the header patterns below.
 */

export interface ParsedTransaction {
  date: Date;
  description: string;
  amount: number; // signed: + money in, − money out
  balance: number | null;
  importKey: string;
}

export interface ParseResult {
  transactions: ParsedTransaction[];
  errors: string[];
  format: string;
}

const DATE_HEADER = /^(transaction\s*date|posting\s*date|date|value\s*date|trans\s*date)$/i;
const DESC_HEADER = /(description|details|narrative|transaction|particulars|reference)/i;
const AMOUNT_HEADER = /^(amount|amount\s*\(zar\)|amount\s*zar|value)$/i;
const IN_HEADER = /^(money\s*in|credit|credits|deposit|deposits|in)$/i;
const OUT_HEADER = /^(money\s*out|debit|debits|withdrawal|withdrawals|out)$/i;
const FEE_HEADER = /^(fee|fees|charges?)$/i;
const BALANCE_HEADER = /^(balance|running\s*balance|closing\s*balance)$/i;

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
};

/** Accepts Date objects (from Excel) and the date spellings SA banks use. */
export function parseStatementDate(v: unknown): Date | null {
  if (v instanceof Date && !isNaN(v.getTime())) {
    return new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate()));
  }
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    // Excel serial day number
    const d = XLSX.SSF.parse_date_code(v);
    if (d) return new Date(Date.UTC(d.y, d.m - 1, d.d));
  }
  const s = String(v ?? '').trim();
  if (!s) return null;
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) return utc(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) return utc(+m[1], +m[2], +m[3]);
  // South African exports put the day first: 05/11/2026
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/))) return utc(+m[3], +m[2], +m[1]);
  if ((m = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3,4})[A-Za-z]*[\s-](\d{2,4})/))) {
    const mon = MONTHS[m[2].toLowerCase()];
    if (mon === undefined) return null;
    const year = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return utc(year, mon + 1, +m[1]);
  }
  return null;
}

function utc(y: number, mo: number, d: number): Date | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, mo - 1, d));
  return isNaN(date.getTime()) ? null : date;
}

/** "R 1 234.50", "-1,234.50", "(150.00)", "150.00 Dr", "150.00 Cr" → number. */
export function parseAmount(v: unknown): number | null {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  let s = String(v ?? '').trim();
  if (!s) return null;
  let sign = 1;
  if (/\bdr\b/i.test(s)) { sign = -1; s = s.replace(/\bdr\b/i, ''); }
  if (/\bcr\b/i.test(s)) { s = s.replace(/\bcr\b/i, ''); }
  if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1); }
  s = s.replace(/[R\s ]/g, '');
  // "1.234,56" style (comma as decimal mark)
  if (/^-?\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s) || /^-?\d+,\d{1,2}$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else {
    s = s.replace(/,/g, '');
  }
  const n = Number(s);
  return isFinite(n) && s !== '' && s !== '-' ? sign * n : null;
}

export function importKeyFor(date: Date, amount: number, description: string, occurrence: number): string {
  const base = `${date.toISOString().slice(0, 10)}|${amount.toFixed(2)}|${description.toLowerCase().replace(/\s+/g, ' ').trim()}|${occurrence}`;
  return crypto.createHash('sha1').update(base).digest('hex');
}

function readRows(buffer: Buffer, filename: string): any[][] {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' }) as any[][];
  }
  const text = buffer.toString('utf8').replace(/^﻿/, '');
  const delimiter = (text.split('\n').slice(0, 20).join('\n').match(/;/g)?.length ?? 0) >
    (text.split('\n').slice(0, 20).join('\n').match(/,/g)?.length ?? 0) ? ';' : ',';
  return parse(text, {
    delimiter,
    relax_column_count: true,
    relax_quotes: true,
    skip_empty_lines: true,
    trim: true,
  }) as any[][];
}

interface ColumnMap {
  headerRow: number;
  date: number;
  desc: number[];
  amount: number | null;
  moneyIn: number | null;
  moneyOut: number | null;
  fee: number | null;
  balance: number | null;
}

function findColumns(rows: any[][]): ColumnMap | null {
  for (let r = 0; r < Math.min(rows.length, 40); r++) {
    const cells = rows[r].map((c) => String(c ?? '').trim());
    const date = cells.findIndex((c) => DATE_HEADER.test(c));
    if (date < 0) continue;
    const amount = cells.findIndex((c) => AMOUNT_HEADER.test(c));
    const moneyIn = cells.findIndex((c) => IN_HEADER.test(c));
    const moneyOut = cells.findIndex((c) => OUT_HEADER.test(c));
    if (amount < 0 && (moneyIn < 0 || moneyOut < 0)) continue;
    // Prefer a plain "Description" column; fall back to anything that looks
    // like one. Capitec has both "Description" and "Original Description".
    let desc = cells
      .map((c, i) => ({ c, i }))
      .filter(({ c, i }) => i !== date && DESC_HEADER.test(c) && !/original/i.test(c) && !/date/i.test(c))
      .map(({ i }) => i);
    if (desc.length === 0) {
      desc = cells.map((_, i) => i).filter((i) => i !== date && i !== amount && i !== moneyIn && i !== moneyOut);
    }
    const fee = cells.findIndex((c) => FEE_HEADER.test(c));
    const balance = cells.findIndex((c) => BALANCE_HEADER.test(c));
    return {
      headerRow: r,
      date,
      desc: desc.slice(0, 2),
      amount: amount >= 0 ? amount : null,
      moneyIn: moneyIn >= 0 ? moneyIn : null,
      moneyOut: moneyOut >= 0 ? moneyOut : null,
      fee: fee >= 0 ? fee : null,
      balance: balance >= 0 ? balance : null,
    };
  }
  return null;
}

export function parseBankStatement(buffer: Buffer, filename: string): ParseResult {
  const errors: string[] = [];
  let rows: any[][];
  try {
    rows = readRows(buffer, filename);
  } catch (e) {
    return { transactions: [], errors: [`Could not read the file: ${(e as Error).message}`], format: 'unknown' };
  }

  const raw: Omit<ParsedTransaction, 'importKey'>[] = [];
  let format = 'unknown';
  const cols = findColumns(rows);

  if (cols) {
    format = 'header';
    for (let r = cols.headerRow + 1; r < rows.length; r++) {
      const row = rows[r];
      const date = parseStatementDate(row[cols.date]);
      if (!date) continue; // totals, blank lines, footers
      const description = cols.desc.map((i) => String(row[i] ?? '').trim()).filter(Boolean).join(' — ');
      let amount: number | null = null;
      if (cols.amount != null) {
        amount = parseAmount(row[cols.amount]);
      } else {
        const inn = parseAmount(row[cols.moneyIn!]) ?? 0;
        const out = parseAmount(row[cols.moneyOut!]) ?? 0;
        // Money-out columns are sometimes already negative, sometimes not.
        amount = Math.abs(inn) - Math.abs(out);
      }
      if (cols.fee != null) {
        const fee = parseAmount(row[cols.fee]);
        if (fee) amount = (amount ?? 0) - Math.abs(fee);
      }
      if (amount == null || amount === 0) {
        if (amount == null) errors.push(`Row ${r + 1}: could not read the amount`);
        continue;
      }
      const balance = cols.balance != null ? parseAmount(row[cols.balance]) : null;
      raw.push({ date, description: description || '(no description)', amount, balance });
    }
  } else if (rows.some((row) => String(row[0] ?? '').trim().toUpperCase() === 'HIST')) {
    // Standard Bank header-less CSV: HIST,yyyymmdd,,amount,description,reference,...
    format = 'standard-bank-hist';
    rows.forEach((row, r) => {
      if (String(row[0] ?? '').trim().toUpperCase() !== 'HIST') return;
      const date = parseStatementDate(row[1]);
      const amount = parseAmount(row[3]);
      if (!date || amount == null || amount === 0) {
        errors.push(`Row ${r + 1}: could not read the date or amount`);
        return;
      }
      const description = [row[4], row[5]].map((c) => String(c ?? '').trim()).filter(Boolean).join(' — ');
      raw.push({ date, description: description || '(no description)', amount, balance: null });
    });
  } else {
    return {
      transactions: [],
      errors: [
        'Could not find the columns in this file. It needs a header row with a date column, a description column, and either an Amount column or Money In / Money Out columns.',
      ],
      format,
    };
  }

  // Two genuinely identical lines on one day (e.g. two R50 airtime buys)
  // must both be kept, so the fingerprint counts repeats within the file.
  const seen = new Map<string, number>();
  const transactions = raw.map((t) => {
    const base = `${t.date.toISOString().slice(0, 10)}|${t.amount.toFixed(2)}|${t.description.toLowerCase()}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { ...t, importKey: importKeyFor(t.date, t.amount, t.description, n) };
  });

  return { transactions, errors: errors.slice(0, 20), format };
}

/** Finds the first budget item whose keywords appear in the description. */
export function matchBudgetItem<T extends { _id: unknown; keywords: string[]; type: string }>(
  description: string,
  amount: number,
  items: T[]
): T | null {
  const d = description.toLowerCase();
  for (const item of items) {
    // Income items only match money coming in, and everything else only
    // money going out, so "UIF" in a refund line can't be filed as income.
    if ((item.type === 'Income') !== amount > 0) continue;
    if (item.keywords.some((k) => k.trim() && d.includes(k.trim().toLowerCase()))) return item;
  }
  return null;
}
