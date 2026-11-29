// Period parsing for INE Uruguay spreadsheets.
//
// INE writes the same idea in many shapes: real Excel dates, ISO strings, a year column next to
// a month column, "Ene-2024", "Enero 2024", "2024-01", quarters ("I-2024", "Trim. I 2024",
// "Ene-Mar 2024"), a bare year, and a year written once above twelve month names. Every parser
// here is strict on purpose: a cell that only *looks* like a period (a census count of 2011, an
// industry code) must not turn a table into a time series, so ambiguous inputs return null and
// the caller decides with context.

/** D daily, M monthly, T moving quarter (published monthly), Q quarter, S semester, A annual. */
export type Frequency = "D" | "M" | "T" | "Q" | "S" | "A";

export interface Period {
  /** Sortable key: "2024", "2024-S1", "2024-Q1", "2024-01", "2024-03T" (moving quarter closing in March) or "2024-01-15". */
  key: string;
  /** First day covered, as YYYYMMDD (used by the `date` filter). */
  start: string;
  freq: Frequency;
  /** Label as INE wrote it, when it carries information the key does not (moving quarters). */
  label?: string;
}

const MONTHS: Record<string, number> = {
  ene: 1, enero: 1, jan: 1,
  feb: 2, febrero: 2,
  mar: 3, marzo: 3,
  abr: 4, abril: 4, apr: 4,
  may: 5, mayo: 5,
  jun: 6, junio: 6,
  jul: 7, julio: 7,
  ago: 8, agosto: 8, aug: 8,
  set: 9, sep: 9, sept: 9, setiembre: 9, septiembre: 9,
  oct: 10, octubre: 10,
  nov: 11, noviembre: 11,
  dic: 12, diciembre: 12, dec: 12,
};

const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4 };

export const MIN_YEAR = 1850;
export const MAX_YEAR = 2100;

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim();
}

export function monthOf(v: unknown): number | null {
  if (typeof v === "number") return Number.isInteger(v) && v >= 1 && v <= 12 ? v : null;
  if (typeof v !== "string") return null;
  const t = fold(v).replace(/(\s*\(\s*[\dp]{1,2}\s*\))+\s*$/, "").replace(/[.*\s]+$/g, "").trim();
  return MONTHS[t] ?? null;
}

export function yearOf(v: unknown): number | null {
  let n: number | null = null;
  if (typeof v === "number" && Number.isInteger(v)) n = v;
  else if (typeof v === "string") {
    // "2024", "2024 (1)", "2024*", "2024 (p)" — a footnote mark after the year is common.
    const m = v.trim().match(/^(\d{4})\s*(\(\s*\w{1,3}\s*\)|\*+|\(p\))?\.?$/i);
    if (m) n = Number(m[1]);
  }
  return n !== null && n >= MIN_YEAR && n <= MAX_YEAR ? n : null;
}

function twoDigitYear(y: number): number {
  return y < 50 ? 2000 + y : 1900 + y;
}

export function monthly(year: number, month: number, label?: string): Period {
  return { key: `${year}-${pad(month)}`, start: `${year}${pad(month)}01`, freq: "M", ...(label ? { label } : {}) };
}

export function annual(year: number): Period {
  return { key: String(year), start: `${year}0101`, freq: "A" };
}

/** A three-month window keyed by its closing month (INE publishes one every month). */
function movingQuarter(year: number, from: number, to: number, label: string): Period {
  const startYear = from > to ? year - 1 : year;
  return { key: `${year}-${pad(to)}T`, start: `${startYear}${pad(from)}01`, freq: "T", label: label.trim() };
}

function quarterly(year: number, q: number, label?: string): Period {
  return { key: `${year}-Q${q}`, start: `${year}${pad((q - 1) * 3 + 1)}01`, freq: "Q", ...(label ? { label } : {}) };
}

function semester(year: number, s: number, label?: string): Period {
  return { key: `${year}-S${s}`, start: `${year}${s === 1 ? "01" : "07"}01`, freq: "S", ...(label ? { label } : {}) };
}

function daily(d: Date): Period {
  const y = d.getUTCFullYear();
  const key = `${y}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  return { key, start: key.replace(/-/g, ""), freq: "D" };
}

/** A real date (Excel serial already converted by SheetJS, or an ISO string). */
export function dateOf(v: unknown): Date | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    const y = v.getUTCFullYear();
    return y >= MIN_YEAR && y <= MAX_YEAR ? v : null;
  }
  if (typeof v === "string") {
    const m = v.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ][\d:.]+Z?)?$/);
    if (m) {
      const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
      return yearOf(+m[1]!) ? d : null;
    }
    const e = v.trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (e) {
      const d = new Date(Date.UTC(+e[3]!, +e[2]! - 1, +e[1]!));
      return yearOf(+e[3]!) ? d : null;
    }
    // "1° de Diciembre/1969", "1º de enero de 2026" — the date a value entered into force.
    const g = fold(v).match(/^(\d{1,2})\s*[°ºo]?\s*de\s+([a-z]+)\s*(?:\/|de)?\s*(\d{4})$/);
    if (g) {
      const mo = monthOf(g[2]!);
      if (mo && yearOf(+g[3]!)) return new Date(Date.UTC(+g[3]!, mo - 1, +g[1]!));
    }
  }
  return null;
}

/**
 * A self-contained period in ONE cell (anything except a bare year, which is ambiguous on its
 * own and is handled by the caller). Dates are returned as daily; the caller collapses a run of
 * first-of-month dates to monthly once it has seen the spacing.
 */
export function periodOfCell(v: unknown): Period | null {
  const d = dateOf(v);
  if (d) return daily(d);
  if (typeof v !== "string") return null;
  const raw = v.trim();
  if (!raw || raw.length > 40) return null;
  // Footnote marks INE appends to a period: "Abril - Junio/07 (2)", "2024*", "Junio (p)".
  const s = fold(raw)
    .replace(/\s+/g, " ")
    .replace(/(\s*\(\s*[\dp]{1,2}\s*\))+\s*$/, "")
    .replace(/[*]+$/, "")
    .trim();

  // "Total 2006", "Promedio 2024", "Año 2024": the annual figure printed under the months.
  let a = s.match(/^(?:total|promedio|ano|media)\s*(?:anual|del ano)?\s*(\d{4})$/);
  if (a && yearOf(+a[1]!)) return { ...annual(+a[1]!), label: raw };

  // 2024-01 / 2024/01 / 2024.01 / 2024m01
  let m = s.match(/^(\d{4})\s*[-/.m]\s*(\d{1,2})$/);
  if (m && yearOf(+m[1]!) && +m[2]! >= 1 && +m[2]! <= 12) return monthly(+m[1]!, +m[2]!);
  // 01/2024 / 01-2024
  m = s.match(/^(\d{1,2})\s*[-/]\s*(\d{4})$/);
  if (m && yearOf(+m[2]!) && +m[1]! >= 1 && +m[1]! <= 12) return monthly(+m[2]!, +m[1]!);

  // Moving or calendar quarter written as a month range: "ene-mar 2024", "dic 23 - feb 24", "nov-ene 2025".
  m = s.match(/^([a-z]{3,10})\.?\s*(\d{2,4})?\s*[-–/]\s*([a-z]{3,10})\.?\s*[-/ ]?\s*(\d{2,4})$/);
  if (m) {
    const a = monthOf(m[1]!);
    const b = monthOf(m[3]!);
    if (a && b) {
      let y = +m[4]!;
      if (y < 100) y = twoDigitYear(y);
      if (yearOf(y)) return movingQuarter(y, a, b, raw);
    }
  }

  // "ene-2024", "ene 24", "enero 2024", "ene.2024", "enero-24", "ene/24"
  m = s.match(/^([a-z]{3,10})\.?\s*[-/ .]?\s*(\d{2,4})$/);
  if (m) {
    const mo = monthOf(m[1]!);
    let y = +m[2]!;
    if (mo && m[2]!.length !== 3) {
      if (y < 100) y = twoDigitYear(y);
      if (yearOf(y)) return monthly(y, mo);
    }
  }
  // "2024 enero", "2024-ene"
  m = s.match(/^(\d{4})\s*[-/ ]\s*([a-z]{3,10})\.?$/);
  if (m) {
    const mo = monthOf(m[2]!);
    if (mo && yearOf(+m[1]!)) return monthly(+m[1]!, mo);
  }

  // Quarters: "i-2024", "trim. i 2024", "trimestre 1 2024", "1er trimestre 2024", "2024-t1", "2024 q1", "t1 2024"
  m = s.match(/^(?:(?:trim(?:estre)?\.?|t|q)\s*)?(i{1,3}|iv|[1-4])(?:er|do|ro|to|°|º)?\s*(?:trim(?:estre)?\.?)?\s*[-/ ]?\s*(?:de\s*)?(\d{4})$/);
  if (m && /trim|^t|^q|^i|^iv|-|\s/.test(s)) {
    const q = ROMAN[m[1]!] ?? Number(m[1]);
    if (q >= 1 && q <= 4 && yearOf(+m[2]!) && (/[a-z]/.test(s) || /-/.test(s))) return quarterly(+m[2]!, q, raw);
  }
  m = s.match(/^(\d{4})\s*[-/ ]?\s*(?:t|q|trim\.?\s*)(i{1,3}|iv|[1-4])$/);
  if (m && yearOf(+m[1]!)) {
    const q = ROMAN[m[2]!] ?? Number(m[2]);
    if (q >= 1 && q <= 4) return quarterly(+m[1]!, q, raw);
  }
  // Semesters: "1er semestre 2024", "semestre i 2024", "2024-s1"
  m = s.match(/^(?:(?:sem(?:estre)?\.?|s)\s*)?(i{1,2}|[12])(?:er|do|°|º)?\s*(?:sem(?:estre)?\.?)\s*[-/ ]?\s*(?:de\s*)?(\d{4})$/);
  if (m && yearOf(+m[2]!)) return semester(+m[2]!, ROMAN[m[1]!] ?? Number(m[1]), raw);
  m = s.match(/^(\d{4})\s*[-/ ]?\s*s(1|2)$/);
  if (m && yearOf(+m[1]!)) return semester(+m[1]!, Number(m[2]), raw);

  return null;
}

/** Collapses a sorted run of daily periods to monthly when every one falls on the 1st. */
export function normaliseDaily(periods: Period[]): Period[] {
  const days = periods.filter((p) => p.freq === "D");
  if (days.length < 2 || days.length !== periods.length) return periods;
  if (!days.every((p) => p.key.endsWith("-01"))) return periods;
  const months = new Set(days.map((p) => p.key.slice(0, 7)));
  if (months.size !== days.length) return periods; // two firsts in one month: not monthly
  // Twelve first-of-January dates in a row is an annual series written as dates.
  if (days.every((p) => p.key.slice(5, 7) === "01")) {
    const years = days.map((p) => +p.key.slice(0, 4));
    const yearly = years.every((y, i) => i === 0 || y - years[i - 1]! === 1);
    if (yearly) return days.map((p) => annual(+p.key.slice(0, 4)));
  }
  return days.map((p) => monthly(+p.key.slice(0, 4), +p.key.slice(5, 7)));
}

export function compareKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
