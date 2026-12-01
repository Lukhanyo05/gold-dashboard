/**
 * Reads a bank statement PDF in the browser and turns it into plain rows
 * (date, description, signed amount, balance) that the normal CSV importer
 * understands. The PDF and any password never leave the browser.
 *
 * South African banks lay their PDFs out differently (Capitec has Money In /
 * Money Out / Fee / Balance; FNB marks credits "Cr"; Standard Bank puts the
 * date beside the balance), so rather than knowing each layout this:
 *   1. rebuilds the text lines from where each word sits on the page,
 *   2. keeps lines that carry a date and at least one money figure,
 *   3. takes the last figure on a line as the running balance, and
 *   4. works out each amount from how the balance moved since the line
 *      before, checking it against the figures printed on the line.
 * Where a balance can't be used, it falls back to the signs the bank prints
 * (a minus, brackets, "Dr" or "Cr") and reports those lines as guesses.
 */

export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  w: number;
  page: number;
}

export interface StatementRow {
  date: string; // yyyy-mm-dd
  description: string;
  amount: number; // + money in, − money out
  balance: number | null;
}

export interface PdfParseResult {
  rows: StatementRow[];
  guessed: number; // amounts whose sign had to be guessed
  pages: number;
}

export class PdfPasswordError extends Error {
  readonly incorrect: boolean;
  constructor(incorrect: boolean) {
    super(incorrect ? 'That password is not right' : 'This PDF is password protected');
    this.incorrect = incorrect;
  }
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

// A whole cell that is a money figure: "1 234.56", "-150.00", "(150.00)",
// "150.00 Cr", "150.00Dr", "R 1,234.56", "150.00-", "1.234,56".
const MONEY_CELL = /^\(?-?\s?R?\s?\d{1,3}(?:[ ,.\u00a0]?\d{3})*[.,]\d{2}\)?\s?-?\s?(?:cr|dr)?$/i;
// A money figure at the end of a longer cell (used only as a fallback).
const MONEY_TAIL = /(\(?-?\s?R?\s?\d{1,3}(?:[ ,\u00a0]\d{3})*[.,]\d{2}\)?-?\s?(?:cr|dr)?)$/i;

const OPENING = /(opening\s+balance|balance\s+brought\s+forward|brought\s+forward|balance\s+b\/f|previous\s+(?:statement\s+)?balance)/i;
const NOT_A_TRANSACTION = /(opening\s+balance|closing\s+balance|brought\s+forward|carried\s+forward|balance\s+[bc]\/f|^total|total\s+(?:debits|credits|fees|money)|statement\s+(?:date|period)|available\s+balance|page\s+\d)/i;
const INCOME_WORDS = /(salary|deposit|received|refund|reversal|interest\s+(?:earned|received)|transfer\s+in|credit\s+transfer|cash\s+deposit|uif|payout|inward)/i;

interface Money {
  value: number; // signed when the bank shows a sign, else positive
  explicit: boolean; // the bank showed a sign (−, brackets, Dr or Cr)
}

export function parseMoney(raw: string): Money | null {
  let s = raw.trim();
  let sign = 1;
  let explicit = false;
  if (/dr$/i.test(s)) { sign = -1; explicit = true; s = s.slice(0, -2); }
  else if (/cr$/i.test(s)) { explicit = true; s = s.slice(0, -2); }
  s = s.trim();
  if (/^\(.*\)$/.test(s)) { sign = -1; explicit = true; s = s.slice(1, -1); }
  if (s.endsWith('-')) { sign = -1; explicit = true; s = s.slice(0, -1); }
  if (s.startsWith('-')) { sign = -1; explicit = true; s = s.slice(1); }
  s = s.replace(/[R\s\u00a0]/g, '');
  if (/^\d{1,3}(\.\d{3})+,\d{2}$/.test(s) || /^\d+,\d{2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  const n = Number(s);
  if (!isFinite(n) || s === '') return null;
  return { value: sign * n, explicit };
}

interface DateParts { y: number | null; m: number; d: number }

/** Reads a date at the start of a cell; returns it and the rest of the cell. */
function leadingDate(cell: string): { date: DateParts; rest: string } | null {
  const s = cell.trim();
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})\b\s*(.*)$/))) {
    return { date: { y: +m[1], m: +m[2], d: +m[3] }, rest: m[4] };
  }
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b\s*(.*)$/))) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return { date: { y, m: +m[2], d: +m[1] }, rest: m[4] };
  }
  if ((m = s.match(/^(\d{1,2})[\s-]?([A-Za-z]{3})[A-Za-z]*\.?(?:[\s-](\d{4}|\d{2}))?(?![A-Za-z])\s*(.*)$/))) {
    const mon = MONTHS[m[2].toLowerCase()];
    if (!mon) return null;
    const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : null;
    return { date: { y, m: mon, d: +m[1] }, rest: m[4] };
  }
  return null;
}

/** Standard Bank prints the date as "MM DD" in a column of its own. */
function monthDayCell(cell: string): DateParts | null {
  const m = cell.trim().match(/^(\d{2})\s(\d{2})$/);
  if (!m) return null;
  const mo = +m[1];
  const d = +m[2];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? { y: null, m: mo, d } : null;
}

function validDay(p: DateParts) {
  return p.m >= 1 && p.m <= 12 && p.d >= 1 && p.d <= 31;
}

interface Line {
  page: number;
  y: number;
  cells: string[];
  text: string;
}

/** Groups words into lines (same height on the page) and lines into cells. */
export function buildLines(items: PdfTextItem[]): Line[] {
  const lines: Line[] = [];
  const pages = [...new Set(items.map((i) => i.page))].sort((a, b) => a - b);
  for (const page of pages) {
    const onPage = items.filter((i) => i.page === page && i.str.trim() !== '').sort((a, b) => b.y - a.y || a.x - b.x);
    const groups: PdfTextItem[][] = [];
    for (const it of onPage) {
      const g = groups[groups.length - 1];
      if (g && Math.abs(g[0].y - it.y) <= 2.5) g.push(it);
      else groups.push([it]);
    }
    for (const g of groups) {
      g.sort((a, b) => a.x - b.x);
      const cells: string[] = [];
      let cur = '';
      let end = -Infinity;
      for (const it of g) {
        const gap = it.x - end;
        if (cur && gap > 6) {
          cells.push(cur.trim());
          cur = it.str;
        } else {
          cur += (cur && gap > 0.8 ? ' ' : '') + it.str;
        }
        end = it.x + it.w;
      }
      if (cur.trim()) cells.push(cur.trim());
      lines.push({ page, y: g[0].y, cells, text: cells.join('  ') });
    }
  }
  return lines;
}

interface Raw {
  date: DateParts;
  description: string;
  figures: Money[]; // amount column(s), balance excluded
  balance: number | null;
}

function subsetMatches(target: number, figures: Money[]): boolean {
  const mags = figures.map((f) => Math.abs(f.value));
  const n = mags.length;
  for (let mask = 1; mask < 1 << n; mask++) {
    let sum = 0;
    for (let i = 0; i < n; i++) if (mask & (1 << i)) sum += mags[i];
    if (Math.abs(sum - target) < 0.011) return true;
  }
  return false;
}

/** Works out each line's signed amount; returns how many lines the balance confirmed. */
function resolve(list: Raw[], opening: number | null) {
  let confirmed = 0;
  let guessed = 0;
  const out: { raw: Raw; amount: number }[] = [];
  let prev = opening;
  for (const r of list) {
    let amount: number | null = null;
    if (prev != null && r.balance != null) {
      const diff = Math.round((r.balance - prev) * 100) / 100;
      if (diff !== 0 && subsetMatches(Math.abs(diff), r.figures)) {
        amount = diff;
        confirmed++;
      }
    }
    if (amount == null) {
      const explicit = r.figures.filter((f) => f.explicit && f.value !== 0);
      if (explicit.length) {
        amount = explicit.reduce((s, f) => s + f.value, 0);
      } else if (r.figures.length) {
        const mag = Math.abs(r.figures[0].value);
        amount = INCOME_WORDS.test(r.description) ? mag : -mag;
        guessed++;
      }
    }
    if (amount != null && amount !== 0) out.push({ raw: r, amount });
    if (r.balance != null) prev = r.balance;
  }
  return { out, confirmed, guessed };
}

function iso(p: DateParts, year: number) {
  return `${year}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

/** Turns the words on the statement's pages into transactions. */
export function rowsFromItems(items: PdfTextItem[], today = new Date()): { rows: StatementRow[]; guessed: number } {
  const lines = buildLines(items);

  // The latest full date printed anywhere is taken as the statement's end,
  // which gives a year to dates printed as "05 Nov" or "11 05".
  let endY = today.getFullYear();
  let endM = today.getMonth() + 1;
  let best = 0;
  for (const l of lines) {
    for (const m of l.text.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b|\b(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})\b|\b(\d{1,2})\s([A-Za-z]{3})[A-Za-z]*\s(\d{4})\b/g)) {
      let y: number, mo: number;
      if (m[3]) { y = +m[3]; mo = +m[2]; }
      else if (m[4]) { y = +m[4]; mo = +m[5]; }
      else { y = +m[9]; mo = MONTHS[m[8].toLowerCase()] ?? 0; }
      if (mo < 1 || mo > 12 || y < 2000 || y > today.getFullYear() + 1) continue;
      const key = y * 100 + mo;
      if (key > best) { best = key; endY = y; endM = mo; }
    }
  }
  const yearFor = (p: DateParts) => p.y ?? (p.m <= endM ? endY : endY - 1);

  let opening: number | null = null;
  const raws: Raw[] = [];
  let last: { raw: Raw; line: Line } | null = null;

  for (const line of lines) {
    const moneyIdx = line.cells.map((c, i) => (MONEY_CELL.test(c) ? i : -1)).filter((i) => i >= 0);

    if (opening == null && OPENING.test(line.text) && moneyIdx.length) {
      const m = parseMoney(line.cells[moneyIdx[moneyIdx.length - 1]]);
      if (m) opening = m.value;
    }

    // Find the date: at the start of the first or second cell, or a
    // Standard Bank style "MM DD" cell anywhere on the line.
    let date: DateParts | null = null;
    let dateCell = -1;
    let rest = '';
    for (let i = 0; i < Math.min(2, line.cells.length) && !date; i++) {
      const hit = leadingDate(line.cells[i]);
      if (hit && validDay(hit.date)) { date = hit.date; dateCell = i; rest = hit.rest; }
    }
    if (!date) {
      for (let i = 0; i < line.cells.length; i++) {
        const md = monthDayCell(line.cells[i]);
        if (md) { date = md; dateCell = i; break; }
      }
    }

    if (!date) {
      // A short wrapped line straight under a transaction continues its description.
      if (last && !moneyIdx.length && last.line.page === line.page && last.line.y - line.y < 14
        && line.text.length < 80 && !NOT_A_TRANSACTION.test(line.text) && !/^(date|description|details|balance)\b/i.test(line.text)) {
        last.raw.description = `${last.raw.description} ${line.text}`.trim();
      }
      last = null;
      continue;
    }

    if (NOT_A_TRANSACTION.test(line.text)) { last = null; continue; }

    let figures = moneyIdx.map((i) => parseMoney(line.cells[i])).filter((m): m is Money => !!m);
    let descCells = line.cells.filter((_, i) => i !== dateCell && !moneyIdx.includes(i));
    if (rest) descCells = [rest, ...descCells];
    if (!figures.length) {
      // Fallback: amounts glued onto the end of the text.
      const tail = descCells.join(' ').match(MONEY_TAIL);
      const m = tail ? parseMoney(tail[1]) : null;
      if (!m) { last = null; continue; }
      figures = [m];
      descCells = [descCells.join(' ').slice(0, -tail![1].length)];
    }
    const balance = figures.length >= 2 ? figures[figures.length - 1].value : null;
    const raw: Raw = {
      date,
      description: descCells.join(' ').replace(/\s+/g, ' ').trim(),
      figures: figures.length >= 2 ? figures.slice(0, -1) : figures,
      balance,
    };
    raws.push(raw);
    last = { raw, line };
  }

  // Most statements run oldest-first, some newest-first: use whichever
  // order the running balance agrees with.
  const forward = resolve(raws, opening);
  const backward = resolve([...raws].reverse(), opening);
  const pick = backward.confirmed > forward.confirmed ? backward : forward;

  const rows = pick.out.map(({ raw, amount }) => ({
    date: iso(raw.date, yearFor(raw.date)),
    description: raw.description || '(no description)',
    amount,
    balance: raw.balance,
  }));
  return { rows, guessed: pick.guessed };
}

function csvCell(v: string | number | null) {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function rowsToCsv(rows: StatementRow[]): string {
  const lines = ['Date,Description,Amount,Balance'];
  for (const r of rows) lines.push([r.date, r.description, r.amount.toFixed(2), r.balance == null ? '' : r.balance.toFixed(2)].map(csvCell).join(','));
  return lines.join('\n');
}

/** Opens the PDF (asking for its password if it has one) and reads it. */
export async function readPdfStatement(file: File, password?: string): Promise<PdfParseResult> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const worker = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;

  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data, password });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    const err = e as { name?: string; code?: number };
    if (err?.name === 'PasswordException') throw new PdfPasswordError(err.code === 2);
    throw new Error('Could not open this PDF. Is it a bank statement downloaded from your bank?', { cause: e });
  }

  const items: PdfTextItem[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    for (const it of content.items) {
      if (!('str' in it)) continue;
      items.push({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width, page: p });
    }
  }
  await task.destroy();

  if (!items.some((i) => i.str.trim())) {
    throw new Error('This PDF has no readable text (it may be a scan or photo). Download the statement from your banking app or internet banking instead.');
  }
  const { rows, guessed } = rowsFromItems(items);
  return { rows, guessed, pages: items.length ? Math.max(...items.map((i) => i.page)) : 0 };
}
