import * as XLSX from "xlsx";
import type { Catalog } from "../src/catalog.js";
import type { ParsedTable } from "../src/sheet/parse.js";
import { parseBuffer } from "../src/sheet/parse.js";
import type { TableSource } from "../src/source.js";

/** An .xlsx buffer from arrays of rows, one entry per sheet. */
export function workbook(sheets: Record<string, unknown[][]>): Buffer {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows, { cellDates: true }), name);
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export const d = (y: number, m: number, day = 1) => new Date(Date.UTC(y, m - 1, day));

/** IPC-like sheet: titles, a two-row header, monthly dates in column A. */
export function ipcSheet(): unknown[][] {
  const rows: unknown[][] = [
    ["Índice de Precios del Consumo"],
    ["Total País"],
    ["Base Octubre 2022 = 100"],
    [null, "Número", "Variaciones", null],
    ["Mes y año", "Índice", "Mensual", "Acum.12 meses"],
  ];
  let idx = 100;
  for (let i = 0; i < 14; i++) {
    const y = 2025 + Math.floor((i + 8) / 12);
    const m = ((i + 8) % 12) + 1;
    idx = +(idx * 1.004).toFixed(4);
    rows.push([d(y, m), idx, 0.4, 4.8]);
  }
  rows.push(["Fuente: Instituto Nacional de Estadística (INE)."]);
  return rows;
}

export function fakeCatalog(): Catalog {
  return {
    generado: "2026-11-29T00:00:00Z",
    operations: [
      { Id: 100, Codigo: "IPC", Nombre: "Índice de Precios del Consumo (IPC)", Descripcion: "Inflación mensual de Uruguay.", Url: "https://example.org/ipc", Tablas: 2, Disponibles: 1 },
      { Id: 105, Codigo: "ECH-AED", Nombre: "Actividad, empleo y desempleo", Descripcion: "Tasas de desempleo por sexo.", Url: "https://example.org/ech", Tablas: 1, Disponibles: 1 },
    ],
    tables: [
      { Id: 1111111, Operacion: 100, Nombre: "IPC general · Total País", Archivo: "ipc.xlsx", Url: "https://example.org/ipc.xlsx", Pagina: "https://example.org/ipc", Estado: "disponible", Periodicidad: "Mensual", Desde: "2025-09", Hasta: "2026-10", Variables: ["Serie (3)"], Series: 3 },
      { Id: 2222222, Operacion: 100, Nombre: "Diccionario", Archivo: "dic.xls", Url: "https://example.org/dic.xls", Pagina: "https://example.org/ipc", Estado: "pendiente", Motivo: "sin serie" },
      { Id: 3333333, Operacion: 105, Nombre: "Tasas ECH", Archivo: "ech.xlsx", Url: "https://example.org/ech.xlsx", Pagina: "https://example.org/ech", Estado: "disponible", Periodicidad: "Mensual", Desde: "2025-09", Hasta: "2026-10", Variables: ["Serie (3)"], Series: 3 },
    ],
  };
}

export function fakeSource(): TableSource & { calls: number } {
  const ipc = parseBuffer(workbook({ IPC: ipcSheet() }));
  const src = {
    calls: 0,
    async get(t: { Url: string }): Promise<ParsedTable> {
      src.calls++;
      if (t.Url.endsWith("ipc.xlsx") || t.Url.endsWith("ech.xlsx")) return ipc;
      throw new Error("not found");
    },
  };
  return src;
}
