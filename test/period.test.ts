import { describe, expect, it } from "vitest";
import { dateOf, monthOf, normaliseDaily, periodOfCell, yearOf } from "../src/sheet/period.js";

describe("periodOfCell", () => {
  it.each([
    ["Ene-2024", "2024-01"],
    ["ene 24", "2024-01"],
    ["Enero 2024", "2024-01"],
    ["Setiembre/2025", "2025-09"],
    ["2024-03", "2024-03"],
    ["03/2024", "2024-03"],
    ["2024 enero", "2024-01"],
  ])("reads the month in %s", (cell, key) => {
    expect(periodOfCell(cell)?.key).toBe(key);
  });

  it("keys a moving quarter by its closing month and keeps INE's label", () => {
    const p = periodOfCell(" Abril - Junio/07 (2)")!;
    expect(p).toMatchObject({ key: "2007-06T", freq: "T", start: "20070401" });
    expect(p.label).toContain("Abril - Junio/07");
  });

  it("starts a quarter that crosses the year in the previous year", () => {
    expect(periodOfCell("Noviembre - Enero/25")).toMatchObject({ key: "2025-01T", start: "20241101" });
  });

  it.each([
    ["I-2024", "2024-Q1"],
    ["Trim. III 2023", "2023-Q3"],
    ["2024-T4", "2024-Q4"],
    ["1er semestre 2024", "2024-S1"],
    ["Total 2006 (2)", "2006"],
  ])("reads %s", (cell, key) => {
    expect(periodOfCell(cell)?.key).toBe(key);
  });

  it("does not read ranges of people or codes as periods", () => {
    for (const c of ["1 - 4", "5 - 19", "100 o más", "TOTAL", "01", "Montevideo"]) expect(periodOfCell(c)).toBeNull();
  });

  it("reads dates as daily", () => {
    expect(periodOfCell(new Date(Date.UTC(2026, 10, 27)))?.key).toBe("2026-11-27");
    expect(periodOfCell("27-11-2026")?.key).toBe("2026-11-27");
  });
});

describe("helpers", () => {
  it("reads a date of entry into force", () => {
    expect(dateOf("1° de Diciembre/1969")?.toISOString().slice(0, 10)).toBe("1969-12-01");
  });

  it("reads months with footnote marks", () => {
    expect(monthOf("Agosto  (1)")).toBe(8);
    expect(monthOf("Abril(16)")).toBe(4);
    expect(monthOf("Dic.")).toBe(12);
  });

  it("reads years with footnotes and rejects other numbers", () => {
    expect(yearOf("2024 (1)")).toBe(2024);
    expect(yearOf(2011)).toBe(2011);
    expect(yearOf(120576)).toBeNull();
    expect(yearOf(12.5)).toBeNull();
  });

  it("collapses first-of-month dates to months and first-of-year dates to years", () => {
    const days = ["2025-01-01", "2025-02-01", "2025-03-01"].map((k) => ({ key: k, start: k.replace(/-/g, ""), freq: "D" as const }));
    expect(normaliseDaily(days).map((p) => p.key)).toEqual(["2025-01", "2025-02", "2025-03"]);
    const years = ["2023-01-01", "2024-01-01", "2025-01-01"].map((k) => ({ key: k, start: k.replace(/-/g, ""), freq: "D" as const }));
    expect(normaliseDaily(years).map((p) => p.key)).toEqual(["2023", "2024", "2025"]);
  });
});
