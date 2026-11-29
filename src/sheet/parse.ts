// Generic reader for INE Uruguay spreadsheets.
//
// INE does not publish an API: it publishes Excel workbooks. Their layouts repeat, though, and
// this module turns any of the recurring ones into the same model the five tools speak — a table
// with variables (groups), the values of each variable, and series of observations keyed by one
// value per variable. The layouts it understands:
//
//   rows    — one period per row (a date, a year + month pair, "Ene-2024", a quarter…) and one
//             series per numeric column, labelled by the header rows above.
//   long    — the same, plus a code column (an IPC division, a department) that repeats every
//             period: the code becomes a variable of its own, labelled from the legend INE
//             prints under the table when there is one.
//   columns — one period per column (a year, a date, a month under a year), one series per row,
//             labelled by the text cells at the start of the row.
//
// Precision over recall: a sheet that does not look like any of them is skipped, never guessed.
// A workbook with several readable sheets adds a "Hoja" variable so nothing is merged blindly.

import * as XLSX from "xlsx";
import {
  annual,
  compareKeys,
  dateOf,
  fold,
  monthOf,
  monthly,
  normaliseDaily,
  periodOfCell,
  yearOf,
  type Frequency,
  type Period,
} from "./period.js";

export type Cell = string | number | boolean | Date | null;
export type Grid = Cell[][];

export interface Value {
  Id: number;
  FK_Variable: number;
  Nombre: string;
}

export interface Group {
  Id: number;
  Nombre: string;
  values: Value[];
}

export interface Observation {
  /** Sortable period key ("2024-01", "2024-Q1", "2024"…). */
  periodo: string;
  /** First day of the period, YYYYMMDD. */
  fecha: string;
  /** As INE wrote it, when it differs from the key (moving quarters). */
  etiqueta?: string;
  valor: number;
}

export interface Series {
  /** One value id per group, in group order. */
  key: number[];
  nombre: string;
  observaciones: Observation[];
}

export interface ParsedTable {
  groups: Group[];
  series: Series[];
  frequency: Frequency | "mixed";
  first: string | null;
  last: string | null;
  /** Title lines, base, footnotes and source lines printed around the table. */
  notes: string[];
  /** Sheets that were read, and the ones skipped with the reason. */
  sheets: { name: string; layout: Layout | null; series: number; reason?: string }[];
}

export type Layout = "rows" | "long" | "columns";

interface SheetSeries {
  labels: string[]; // one label per sheet-level dimension (code column label first, then column label)
  dims: string[]; // dimension names, parallel to labels
  obs: Observation[];
}

interface SheetResult {
  layout: Layout;
  series: SheetSeries[];
  notes: string[];
}

const MAX_HEADER_ROWS = 6;

export const FREQ_LABEL: Record<Frequency, string> = {
  D: "Diaria",
  M: "Mensual",
  T: "Trimestre móvil",
  Q: "Trimestral",
  S: "Semestral",
  A: "Anual",
};
const MIN_PERIODS = 3;

export function readWorkbook(buf: Buffer | Uint8Array): XLSX.WorkBook {
  return XLSX.read(buf, { type: "buffer", cellDates: true, dense: true });
}

export function sheetGrid(ws: XLSX.WorkSheet): Grid {
  return XLSX.utils.sheet_to_json<Cell[]>(ws, { header: 1, raw: true, defval: null, blankrows: true });
}

const isNum = (c: Cell): c is number => typeof c === "number" && Number.isFinite(c);
const isText = (c: Cell): c is string => typeof c === "string" && c.trim() !== "";
const clean = (s: string) => s.replace(/\s+/g, " ").replace(/\s*\(\d\)\s*$/, "").trim();

/** Cells that mean "no data" in INE tables. */
function numeric(c: Cell): number | null {
  if (isNum(c)) return c;
  if (typeof c === "string") {
    const t = c.trim();
    // A number stored as text, Uruguayan or plain notation. Footnote marks are tolerated.
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?\*?$/.test(t)) return Number(t.replace(/\./g, "").replace(",", ".").replace("*", ""));
    if (/^-?\d+(,\d+)?\*?$/.test(t)) return Number(t.replace(",", ".").replace("*", ""));
    if (/^-?\d+\.\d+\*?$/.test(t)) return Number(t.replace("*", ""));
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Row-oriented: one period per row.
// ---------------------------------------------------------------------------------------------

interface RowPeriod {
  row: number;
  period: Period;
  /** Columns consumed by the period (so they are not read as values). */
  cols: number[];
}

/** Detect the period of every row, carrying a year written once above month rows. */
function rowPeriods(grid: Grid): RowPeriod[] {
  const out: RowPeriod[] = [];
  let carryYear: number | null = null;
  let carryAge = 0;
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r] ?? [];
    carryAge++;
    let found: RowPeriod | null = null;
    // Look in the first three columns, left to right.
    for (let c = 0; c < Math.min(3, row.length) && !found; c++) {
      const v = row[c];
      if (v === null || v === undefined || v === "") continue;
      const p = periodOfCell(v);
      if (p) {
        found = { row: r, period: p, cols: [c] };
        break;
      }
      const y = yearOf(v);
      if (y !== null) {
        // Year + month in the next column. A numeric month must cycle 1..12 down the rows,
        // or it is data (a count of 7) sitting next to a year.
        const next = row[c + 1] ?? null;
        const mo = monthOf(next);
        if (mo !== null && (typeof next !== "number" || isMonthColumn(grid, r, c + 1))) {
          const sameRowMonth = typeof next === "string" && row.slice(c + 2).some((x) => numeric(x) !== null);
          if (typeof next === "number" || sameRowMonth) {
            found = { row: r, period: monthly(y, mo), cols: [c, c + 1] };
            carryYear = y;
            carryAge = 0;
            break;
          }
        }
        // A year with data on its own row is annual; a bare year row heads the months below it.
        if (row.slice(c + 1).some((x) => numeric(x) !== null)) {
          found = { row: r, period: annual(y), cols: [c] };
          break;
        }
        carryYear = y;
        carryAge = 0;
        break;
      }
      const mo = typeof v === "string" ? monthOf(v) : null;
      if (mo !== null && carryYear !== null && carryAge <= 24) {
        found = { row: r, period: monthly(carryYear, mo), cols: [c] };
        break;
      }
      // Only the first non-empty cell decides, except an empty/label first column before a year.
      if (isText(v) && c === 0 && !isText(row[1] ?? null) && yearOf(row[1] ?? null) === null) break;
    }
    if (found) out.push(found);
  }
  return out;
}

/** A numeric 1..12 column is a month column when it cycles through months down the rows. */
function isMonthColumn(grid: Grid, r: number, c: number): boolean {
  const seq: number[] = [];
  for (let i = Math.max(0, r - 14); i < Math.min(grid.length, r + 14); i++) {
    const v = grid[i]?.[c];
    // A long table repeats each month once per category (1, 1, 2, 2…): count changes only.
    if (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 12 && seq[seq.length - 1] !== v) seq.push(v);
  }
  if (seq.length < 3) return false;
  let steps = 0;
  for (let i = 1; i < seq.length; i++) if (seq[i] === seq[i - 1]! + 1 || (seq[i] === 1 && seq[i - 1] === 12)) steps++;
  return steps >= seq.length - 2;
}

/** Longest run of period rows where gaps are short (blank or note rows between years are fine). */
function longestRun(periods: RowPeriod[]): RowPeriod[] {
  let best: RowPeriod[] = [];
  let cur: RowPeriod[] = [];
  for (const p of periods) {
    const prev = cur[cur.length - 1];
    // Same period column (the last one consumed): a year printed only on January still belongs.
    if (prev && (p.row - prev.row > 7 || Math.max(...p.cols) !== Math.max(...prev.cols))) {
      if (cur.length > best.length) best = cur;
      cur = [];
    }
    cur.push(p);
  }
  if (cur.length > best.length) best = cur;
  return best;
}

function headerLabels(grid: Grid, firstDataRow: number, cols: number[], periodCols: number[]): { labels: Map<number, string>; titleRows: number[] } {
  // Header rows: walk up from the first data row while rows carry text in the value columns.
  const rows: number[] = [];
  for (let r = firstDataRow - 1; r >= 0 && rows.length < MAX_HEADER_ROWS; r--) {
    const row = grid[r] ?? [];
    const textInCols = cols.some((c) => isText(row[c] ?? null) || (typeof row[c] === "number" && yearOf(row[c]!) !== null));
    if (!textInCols) {
      // Before the header: blank spacers and a year row that heads the first block ("2004").
      const onlyPeriodCols = row.every((c, i) => c === null || c === "" || periodCols.includes(i) || i < Math.min(...cols));
      if (rows.length === 0 && onlyPeriodCols) continue;
      break;
    }
    rows.unshift(r);
  }
  const labels = new Map<number, string>();
  const parts = new Map<number, string[]>();
  rows.forEach((r, idx) => {
    const row = grid[r] ?? [];
    const last = idx === rows.length - 1;
    let fill: string | null = null;
    const minCol = Math.min(...cols, ...periodCols.map((p) => p + 1));
    for (let c = minCol; c <= Math.max(...cols); c++) {
      const v = row[c];
      const txt = isText(v) ? clean(v) : typeof v === "number" ? String(v) : v instanceof Date ? v.toISOString().slice(0, 10) : null;
      // Group headers (upper rows) span to the right until the next one; the last row does not.
      if (txt) fill = txt;
      else if (last) fill = null;
      if (!cols.includes(c)) continue;
      const use = txt ?? (last ? null : fill);
      if (use) {
        const list = parts.get(c) ?? [];
        if (list[list.length - 1] !== use) list.push(use);
        parts.set(c, list);
      }
    }
  });
  for (const c of cols) labels.set(c, (parts.get(c) ?? []).join(" - ") || `Columna ${XLSX.utils.encode_col(c)}`);
  return { labels, titleRows: rows };
}

function readRows(grid: Grid): SheetResult | null {
  const run = longestRun(rowPeriods(grid));
  if (run.length < MIN_PERIODS) return null;
  const periodCols = [...new Set(run.flatMap((p) => p.cols))];
  const dataRows = run.map((p) => p.row);
  const width = Math.max(...dataRows.map((r) => (grid[r] ?? []).length));

  // Value columns: numeric in at least 30 % of data rows.
  const valueCols: number[] = [];
  const codeCandidates: number[] = [];
  for (let c = 0; c < width; c++) {
    if (periodCols.includes(c)) continue;
    let n = 0;
    let t = 0;
    for (const r of dataRows) {
      const v = grid[r]?.[c] ?? null;
      if (numeric(v) !== null) n++;
      else if (isText(v)) t++;
    }
    if (n >= dataRows.length * 0.3) valueCols.push(c);
    else if (t >= dataRows.length * 0.8) codeCandidates.push(c);
  }
  if (!valueCols.length) return null;

  // Long layout: a text/code column that repeats across periods (each period appears many times).
  const distinctPeriods = new Set(run.map((p) => p.period.key)).size;
  let codeCol: number | null = null;
  if (distinctPeriods < run.length * 0.6) {
    const c = [...codeCandidates, ...valueCols].find((col) => {
      if (col > Math.min(...valueCols.filter((v) => v !== col), Infinity)) return false;
      const vals = new Set(dataRows.map((r) => String(grid[r]?.[col] ?? "").trim()));
      return vals.size >= 2 && vals.size <= run.length / distinctPeriods + 1;
    });
    if (c !== undefined) codeCol = c;
  }
  const finalValueCols = valueCols.filter((c) => c !== codeCol);
  if (!finalValueCols.length) return null;

  const { labels, titleRows } = headerLabels(grid, dataRows[0]!, finalValueCols, periodCols);
  const notes = collectNotes(grid, titleRows[0] ?? dataRows[0]!, dataRows[dataRows.length - 1]!);

  // Collapse first-of-month dates to monthly, per distinct period sequence.
  const periodsByKey = normaliseFromRun(run);

  const codeLabels = codeCol !== null ? legend(grid, dataRows, codeCol) : null;
  const codeName = codeCol !== null ? headerLabels(grid, dataRows[0]!, [codeCol], periodCols).labels.get(codeCol) ?? "Categoría" : null;

  // Monthly rows interleaved with moving quarters (the ECH tables): one variable keeps them apart.
  const multiFreq = new Set(periodsByKey.map((p) => p.freq)).size > 1;

  const byKey = new Map<string, SheetSeries>();
  run.forEach((p, i) => {
    const row = grid[p.row] ?? [];
    const per = periodsByKey[i]!;
    const code = codeCol !== null ? String(row[codeCol] ?? "").trim() : null;
    if (codeCol !== null && !code) return;
    for (const c of finalValueCols) {
      const v = numeric(row[c] ?? null);
      if (v === null) continue;
      const colLabel = labels.get(c)!;
      const labelsOut = code !== null ? [codeLabels?.get(code) ?? code, colLabel] : [colLabel];
      const dims = code !== null ? [codeName!, "Serie"] : ["Serie"];
      if (multiFreq) {
        labelsOut.push(FREQ_LABEL[per.freq]);
        dims.push("Periodicidad");
      }
      const k = labelsOut.join("\u0000");
      const s = byKey.get(k) ?? { labels: labelsOut, dims, obs: [] };
      s.obs.push(obsOf(per, v));
      byKey.set(k, s);
    }
  });
  // With several periodicities a quarterly or annual sub-series can be short; keep it.
  const minObs = multiFreq ? 1 : Math.min(MIN_PERIODS, distinctPeriods);
  const series = [...byKey.values()].filter((s) => s.obs.length >= minObs);
  if (!series.length) return null;
  return { layout: codeCol !== null ? "long" : "rows", series, notes };
}

function normaliseFromRun(run: RowPeriod[]): Period[] {
  const ps = run.map((p) => p.period);
  if (ps.every((p) => p.freq === "D")) {
    // Unique keys only, then map back (long layouts repeat each date).
    const uniq = [...new Map(ps.map((p) => [p.key, p])).values()].sort((a, b) => compareKeys(a.key, b.key));
    const norm = normaliseDaily(uniq);
    const map = new Map(uniq.map((p, i) => [p.key, norm[i]!]));
    return ps.map((p) => map.get(p.key)!);
  }
  return ps;
}

function obsOf(p: Period, v: number): Observation {
  return { periodo: p.key, fecha: p.start, ...(p.label ? { etiqueta: p.label } : {}), valor: v };
}

/** Code → label pairs printed under a long table ("01 | ALIMENTOS Y BEBIDAS NO ALCOHÓLICAS"). */
function legend(grid: Grid, dataRows: number[], codeCol: number): Map<string, string> | null {
  const codes = new Set(dataRows.map((r) => String(grid[r]?.[codeCol] ?? "").trim()));
  const out = new Map<string, string>();
  const last = dataRows[dataRows.length - 1]!;
  for (let r = last + 1; r < Math.min(grid.length, last + 200); r++) {
    const row = grid[r] ?? [];
    for (let c = 0; c < Math.min(4, row.length - 1); c++) {
      const code = row[c];
      const label = row[c + 1];
      if (code === null || code === undefined || !isText(label)) continue;
      const k = String(code).trim();
      const padded = /^\d$/.test(k) ? `0${k}` : k;
      if (codes.has(k)) out.set(k, clean(label));
      else if (codes.has(padded)) out.set(padded, clean(label));
    }
  }
  return out.size ? out : null;
}

function collectNotes(grid: Grid, topRow: number, lastDataRow: number): string[] {
  const notes: string[] = [];
  const push = (row: Cell[]) => {
    const texts = row.filter(isText).map((t) => clean(t));
    if (texts.length && texts.join(" ").length <= 300) notes.push(texts.join(" "));
  };
  for (let r = 0; r < topRow; r++) push(grid[r] ?? []);
  for (let r = lastDataRow + 1; r < Math.min(grid.length, lastDataRow + 15); r++) {
    const row = grid[r] ?? [];
    const texts = row.filter(isText);
    if (texts.length === 1 && row.filter((c) => numeric(c) !== null).length === 0) push(row);
  }
  return [...new Set(notes)].slice(0, 12);
}

// ---------------------------------------------------------------------------------------------
// Column-oriented: one period per column.
// ---------------------------------------------------------------------------------------------

function columnPeriodsOf(row: Cell[], prev: Cell[] | undefined): { col: number; period: Period }[] {
  const out: { col: number; period: Period }[] = [];
  let carry: number | null = null;
  for (let c = 1; c < row.length; c++) {
    const v = row[c];
    if (v === null || v === "") continue;
    const p = periodOfCell(v);
    if (p) {
      out.push({ col: c, period: p });
      continue;
    }
    const y = yearOf(v);
    if (y !== null) {
      out.push({ col: c, period: annual(y) });
      continue;
    }
    // Month names under a year row (merged cells: the year sits on the first month only).
    // Only month NAMES count in a header: a data row of 10, 2, 3, 9 is not October, February…
    const mo = typeof v === "string" ? monthOf(v) : null;
    // The row above must be a header (years and labels), not data where a count reads 1967.
    const prevIsHeader = !!prev && prev.filter((x) => isNum(x) && yearOf(x) === null).length <= 1;
    if (mo !== null && prev && prevIsHeader) {
      for (let k = c; k >= 0; k--) {
        const yy = yearOf(prev[k] ?? null);
        if (yy !== null) {
          carry = yy;
          break;
        }
      }
      if (carry !== null) out.push({ col: c, period: monthly(carry, mo) });
    }
  }
  return out;
}

function readColumns(grid: Grid): SheetResult | null {
  let headerRow = -1;
  let periods: { col: number; period: Period }[] = [];
  for (let r = 0; r < Math.min(grid.length, 40); r++) {
    const ps = columnPeriodsOf(grid[r] ?? [], grid[r - 1]);
    // Month-under-year headers win over the year row above them.
    if (ps.length >= MIN_PERIODS && ps.length >= periods.length) {
      // Periods across a header must increase left to right (or right to left), or they are
      // codes and counts that happen to look like dates.
      const keys = ps.map((p) => p.period.key);
      const up = keys.every((k, i) => i === 0 || compareKeys(k, keys[i - 1]!) > 0);
      const down = keys.every((k, i) => i === 0 || compareKeys(k, keys[i - 1]!) < 0);
      if (!up && !down) continue;
      if (new Set(ps.map((p) => p.period.freq)).size > 1) continue;
      headerRow = r;
      periods = ps;
    }
  }
  if (headerRow < 0) return null;
  const periodCols = periods.map((p) => p.col);
  const firstPeriodCol = Math.min(...periodCols);
  const norm = (() => {
    const ps = periods.map((p) => p.period);
    return ps.every((p) => p.freq === "D") ? normaliseDaily(ps) : ps;
  })();

  const series: SheetSeries[] = [];
  let carryLabel: string | null = null;
  let lastData = headerRow;
  for (let r = headerRow + 1; r < grid.length; r++) {
    const row = grid[r] ?? [];
    const values = periodCols.map((c) => numeric(row[c] ?? null));
    const count = values.filter((v) => v !== null).length;
    const lead = row.slice(0, firstPeriodCol).filter(isText).map((t) => clean(t));
    if (count === 0) {
      // A section heading row ("Montevideo") labels the rows below it.
      if (lead.length === 1 && row.slice(firstPeriodCol).every((c) => c === null || c === "")) carryLabel = lead[0]!;
      continue;
    }
    if (!lead.length) continue;
    if (count < Math.min(MIN_PERIODS, periodCols.length)) continue;
    const label = (carryLabel && !lead.includes(carryLabel) ? [carryLabel, ...lead] : lead).join(" - ");
    const obs: Observation[] = [];
    values.forEach((v, i) => {
      if (v !== null) obs.push(obsOf(norm[i]!, v));
    });
    series.push({ labels: [label], dims: ["Serie"], obs });
    lastData = r;
  }
  if (!series.length) return null;
  const notes = collectNotes(grid, headerRow, lastData);
  return { layout: "columns", series, notes };
}

// ---------------------------------------------------------------------------------------------
// Workbook → table.
// ---------------------------------------------------------------------------------------------

export function readSheet(grid: Grid): SheetResult | null {
  const rows = readRows(grid);
  const cols = readColumns(grid);
  if (rows && cols) {
    const n = (s: SheetResult) => s.series.reduce((a, x) => a + x.obs.length, 0);
    return n(cols) > n(rows) * 1.5 ? cols : rows;
  }
  return rows ?? cols;
}

export function parseWorkbook(wb: XLSX.WorkBook): ParsedTable {
  const sheets: ParsedTable["sheets"] = [];
  const read: { name: string; res: SheetResult }[] = [];
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws) continue;
    let res: SheetResult | null = null;
    try {
      res = readSheet(sheetGrid(ws));
    } catch (err) {
      sheets.push({ name, layout: null, series: 0, reason: err instanceof Error ? err.message : "error" });
      continue;
    }
    if (!res) {
      sheets.push({ name, layout: null, series: 0, reason: "sin serie temporal reconocible" });
      continue;
    }
    sheets.push({ name, layout: res.layout, series: res.series.length });
    read.push({ name, res });
  }
  return assemble(read, sheets);
}

function assemble(read: { name: string; res: SheetResult }[], sheets: ParsedTable["sheets"]): ParsedTable {
  const multiSheet = read.length > 1;
  // Dimension names in order: Hoja (when several sheets), then the sheet-level ones.
  const dimNames: string[] = [];
  if (multiSheet) dimNames.push("Hoja");
  for (const { res } of read) for (const s of res.series) for (const d of s.dims) if (!dimNames.includes(d)) dimNames.push(d);

  const groups: Group[] = dimNames.map((Nombre, i) => ({ Id: i + 1, Nombre, values: [] }));
  const valueId = (g: Group, name: string): number => {
    const found = g.values.find((v) => v.Nombre === name);
    if (found) return found.Id;
    const v: Value = { Id: g.values.length + 1, FK_Variable: g.Id, Nombre: name };
    g.values.push(v);
    return v.Id;
  };

  const series: Series[] = [];
  const notes: string[] = [];
  const freqs = new Set<Frequency>();
  let first: string | null = null;
  let last: string | null = null;
  for (const { name, res } of read) {
    notes.push(...res.notes);
    for (const s of res.series) {
      const key: number[] = groups.map((g) => {
        if (g.Nombre === "Hoja") return valueId(g, name);
        const i = s.dims.indexOf(g.Nombre);
        return i >= 0 ? valueId(g, s.labels[i]!) : valueId(g, "Total");
      });
      const obs = dedupeObs(s.obs);
      for (const o of obs) {
        if (!first || compareKeys(o.periodo, first) < 0) first = o.periodo;
        if (!last || compareKeys(o.periodo, last) > 0) last = o.periodo;
      }
      const f = freqOf(obs);
      if (f) freqs.add(f);
      const nombre = (multiSheet ? [name, ...s.labels] : s.labels).join(" · ");
      series.push({ key, nombre, observaciones: obs });
    }
  }
  return {
    groups,
    series,
    frequency: freqs.size === 1 ? [...freqs][0]! : freqs.size ? "mixed" : "A",
    first,
    last,
    notes: [...new Set(notes)].slice(0, 15),
    sheets,
  };
}

function dedupeObs(obs: Observation[]): Observation[] {
  const m = new Map<string, Observation>();
  for (const o of obs) if (!m.has(o.periodo)) m.set(o.periodo, o);
  return [...m.values()].sort((a, b) => compareKeys(a.periodo, b.periodo));
}

function freqOf(obs: Observation[]): Frequency | null {
  const o = obs[0];
  if (!o) return null;
  const k = o.periodo;
  if (/^\d{4}$/.test(k)) return "A";
  if (/Q\d$/.test(k)) return "Q";
  if (/T$/.test(k)) return "T";
  if (/S\d$/.test(k)) return "S";
  if (/^\d{4}-\d{2}$/.test(k)) return "M";
  return "D";
}

export function parseBuffer(buf: Buffer | Uint8Array): ParsedTable {
  return parseWorkbook(readWorkbook(buf));
}

/** Accent- and case-insensitive containment, used by every text filter. */
export function matches(haystack: string, needle: string): boolean {
  return fold(haystack).includes(fold(needle));
}

export { dateOf };
