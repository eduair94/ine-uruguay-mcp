// The catalogue of INE Uruguay operations and tables, built offline by `npm run catalog`
// (scripts/build-catalog.ts) and shipped as catalog/catalog.json. INE publishes no catalogue and
// no API for its published figures (ANDA serves metadata and microdata); this file is the map from "what INE measures" to "which spreadsheet holds it".

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface CatalogOperation {
  Id: number;
  Codigo: string;
  Nombre: string;
  Descripcion: string;
  /** gub.uy page with the operation's methodology and downloads. */
  Url: string;
  Tablas: number;
  Disponibles: number;
}

export interface CatalogTable {
  Id: number;
  Operacion: number;
  Nombre: string;
  /** File name as INE publishes it. */
  Archivo: string;
  /** Direct download URL of the spreadsheet (the official source of every figure). */
  Url: string;
  /** gub.uy page the spreadsheet is linked from. */
  Pagina: string;
  /** "disponible": readable end to end. "pendiente": listed, not yet readable (reason in Motivo). */
  Estado: "disponible" | "pendiente";
  Motivo?: string;
  Periodicidad?: string;
  Desde?: string | null;
  Hasta?: string | null;
  Variables?: string[];
  Series?: number;
}

export interface Catalog {
  generado: string;
  operations: CatalogOperation[];
  tables: CatalogTable[];
}

const here = path.dirname(fileURLToPath(import.meta.url));

/** catalog/catalog.json next to dist/ or src/ (both one level below the package root). */
export function loadCatalog(file = path.join(here, "..", "catalog", "catalog.json")): Catalog {
  return JSON.parse(fs.readFileSync(file, "utf8")) as Catalog;
}
