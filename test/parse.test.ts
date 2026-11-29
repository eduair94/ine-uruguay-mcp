import { describe, expect, it } from "vitest";
import { parseBuffer } from "../src/sheet/parse.js";
import { d, ipcSheet, workbook } from "./helpers.js";

describe("rows layout", () => {
  it("reads dates down column A and labels series from a two-row header", () => {
    const t = parseBuffer(workbook({ IPC: ipcSheet() }));
    expect(t.groups.map((g) => g.Nombre)).toEqual(["Serie"]);
    expect(t.groups[0]!.values.map((v) => v.Nombre)).toEqual(["Número - Índice", "Variaciones - Mensual", "Variaciones - Acum.12 meses"]);
    expect(t.frequency).toBe("M");
    expect(t.first).toBe("2025-09");
    expect(t.last).toBe("2026-10");
    expect(t.notes).toContain("Base Octubre 2022 = 100");
    expect(t.notes.some((n) => n.startsWith("Fuente"))).toBe(true);
  });

  it("reads a year column next to a month column", () => {
    const rows: unknown[][] = [["Año", "Mes", "General Total Pais", "General Montevideo"]];
    for (let m = 1; m <= 12; m++) rows.push([2025, m, 100 + m, 101 + m]);
    const t = parseBuffer(workbook({ R: rows }));
    expect(t.series).toHaveLength(2);
    expect(t.series[1]!.nombre).toBe("General Montevideo");
    expect(t.series[1]!.observaciones.at(-1)).toMatchObject({ periodo: "2025-12", valor: 113 });
  });

  it("keeps monthly rows, moving quarters and annual totals apart (ECH layout)", () => {
    const rows: unknown[][] = [["Tasa de actividad, empleo y desempleo"], [null, "Desempleo", null], ["Mes, trimestre y año", "Total", "Mujeres"]];
    for (const y of [2025, 2026]) {
      rows.push([y], [null]);
      const names = ["Enero", "Febrero", "Marzo"];
      names.forEach((n, i) => rows.push([`${n} (2)`, 7 + i / 10, 8 + i / 10]));
      rows.push([`Enero - Marzo/${String(y).slice(2)} (2)`, 7.1, 8.1]);
      rows.push([`Total ${y}`, 7.3, 8.3]);
      rows.push([null], [null]);
    }
    const t = parseBuffer(workbook({ ECH: rows }));
    const per = t.groups.find((g) => g.Nombre === "Periodicidad")!;
    expect(per.values.map((v) => v.Nombre).sort()).toEqual(["Anual", "Mensual", "Trimestre móvil"]);
    const serie = t.groups.find((g) => g.Nombre === "Serie")!;
    expect(serie.values.map((v) => v.Nombre)).toEqual(["Desempleo - Total", "Desempleo - Mujeres"]);
    const monthly = t.series.find((s) => s.nombre === "Desempleo - Total · Mensual")!;
    expect(monthly.observaciones.map((o) => o.periodo)).toEqual(["2025-01", "2025-02", "2025-03", "2026-01", "2026-02", "2026-03"]);
    const mq = t.series.find((s) => s.nombre === "Desempleo - Total · Trimestre móvil")!;
    expect(mq.observaciones.at(-1)).toMatchObject({ periodo: "2026-03T", valor: 7.1 });
  });

  it("reads dates of entry into force (minimum wage, BPC)", () => {
    const rows: unknown[][] = [["Salario Mínimo Nacional"], ["Fecha de vigencia", "Importe"]];
    rows.push(["1° de Enero/2025", 23604], ["1° de Julio/2025", 24170], ["1° de Enero/2026", 24572]);
    const t = parseBuffer(workbook({ S: rows }));
    expect(t.series[0]!.observaciones.at(-1)).toMatchObject({ periodo: "2026-01", valor: 24572 });
  });
});

describe("long layout", () => {
  it("turns a repeating code column into a variable labelled from INE's legend", () => {
    const rows: unknown[][] = [["Año", "Mes", "División", "Indice Total País"]];
    for (let m = 1; m <= 4; m++) for (const div of ["01", "02"]) rows.push([2026, m, div, div === "01" ? 110 + m : 120 + m]);
    rows.push([null], ["01", "ALIMENTOS Y BEBIDAS NO ALCOHÓLICAS"], ["02", "BEBIDAS ALCOHÓLICAS Y TABACO"]);
    const t = parseBuffer(workbook({ D: rows }));
    expect(t.groups.map((g) => g.Nombre)).toEqual(["División", "Serie"]);
    expect(t.groups[0]!.values.map((v) => v.Nombre)).toEqual(["ALIMENTOS Y BEBIDAS NO ALCOHÓLICAS", "BEBIDAS ALCOHÓLICAS Y TABACO"]);
    const food = t.series.find((s) => s.nombre.startsWith("ALIMENTOS"))!;
    expect(food.observaciones.map((o) => o.valor)).toEqual([111, 112, 113, 114]);
  });
});

describe("columns layout", () => {
  it("reads years across a header row and one series per row", () => {
    const rows: unknown[][] = [["Visitantes ingresados según motivo"], ["Motivo", 2019, 2020, 2021, 2022], ["Ocio", 10, 2, 3, 9], ["Negocios", 5, 1, 1, 4], ["Fuente: Ministerio de Turismo."]];
    const t = parseBuffer(workbook({ T: rows }));
    expect(t.frequency).toBe("A");
    expect(t.series.map((s) => s.nombre)).toEqual(["Ocio", "Negocios"]);
    expect(t.series[0]!.observaciones.at(-1)).toMatchObject({ periodo: "2022", valor: 9 });
  });

  it("does not read a cross-section with a count that looks like a year as a time series", () => {
    const rows: unknown[][] = [["Entidades por tramo de personal"], ["División", "TOTAL", "1 - 4", "5 - 19"], ["Total", 120576, 102116, 14518], ["Comercio", 1967, 1500, 400], ["Industria", 800, 600, 150]];
    expect(parseBuffer(workbook({ X: rows })).series).toHaveLength(0);
  });
});

describe("workbooks", () => {
  it("adds a Hoja variable when several sheets are readable", () => {
    const t = parseBuffer(workbook({ "Total País": ipcSheet(), Montevideo: ipcSheet() }));
    expect(t.groups[0]).toMatchObject({ Nombre: "Hoja" });
    expect(t.groups[0]!.values.map((v) => v.Nombre)).toEqual(["Total País", "Montevideo"]);
    expect(t.series).toHaveLength(6);
    expect(t.sheets.every((s) => s.layout === "rows")).toBe(true);
  });

  it("reports a dictionary sheet as unreadable instead of guessing", () => {
    const t = parseBuffer(workbook({ Dic: [["Variable", "Descripción"], ["e26", "Sexo"], ["e27", "Edad"]] }));
    expect(t.series).toHaveLength(0);
    expect(t.sheets[0]!.reason).toBeTruthy();
  });

  it("uses Uruguayan number notation stored as text", () => {
    const rows: unknown[][] = [["Mes", "Importe"], ["Ene-2026", "24.572"], ["Feb-2026", "24.572,50"], ["Mar-2026", "25.383"]];
    const t = parseBuffer(workbook({ N: rows }));
    expect(t.series[0]!.observaciones.map((o) => o.valor)).toEqual([24572, 24572.5, 25383]);
  });

  it("ignores a date column that is not first-of-month as monthly (daily UI)", () => {
    const rows: unknown[][] = [["Unidad Indexada"], ["Fecha", "Pesos ($)"]];
    for (let i = 1; i <= 10; i++) rows.push([d(2026, 11, i), 6.6 + i / 1000]);
    const t = parseBuffer(workbook({ UI: rows }));
    expect(t.frequency).toBe("D");
    expect(t.last).toBe("2026-11-10");
  });
});
