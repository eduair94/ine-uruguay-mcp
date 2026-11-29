// Builds catalog/catalog.json and Resources/Catalogo.md.
//
//   npm run catalog            crawl gub.uy, download every spreadsheet, probe it with the reader
//   npm run catalog -- --cache .cache/files   keep the downloads between runs
//
// Politeness: one request at a time with a pause, an identifying User-Agent, and only INE's own
// public pages and files. Ids are stable: a table's id is derived from its URL, and an
// operation's from its curated code, so a rebuild never renumbers what a client already saw.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Catalog, CatalogOperation, CatalogTable } from "../src/catalog.js";
import { FREQ_LABEL, parseBuffer } from "../src/sheet/parse.js";
import { OPERATIONS, SEEDS, START_PAGES, type OperationRule } from "./operations.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "https://www.gub.uy";
const UA = "ine-uruguay-mcp catalog builder (+https://github.com/eduair94/ine-uruguay-mcp)";
const PAUSE_MS = 250;
const MAX_PAGES = 500;

const args = process.argv.slice(2);
const cacheDir = args.includes("--cache") ? args[args.indexOf("--cache") + 1]! : null;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: string): Promise<Response> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { "user-agent": UA } });
      if (res.status >= 500) throw new Error(String(res.status));
      return res;
    } catch (err) {
      if (attempt === 2) throw err;
      await sleep(1500 * (attempt + 1));
    }
  }
  throw new Error("unreachable");
}

/** Canonical download URL: protocol-relative links fixed, path percent-encoded exactly once. */
export function canonicalUrl(href: string): string {
  let u = href.trim().replace(/&amp;/g, "&");
  if (u.startsWith("//")) u = `https:${u}`;
  if (u.startsWith("http://")) u = `https://${u.slice(7)}`;
  try {
    return encodeURI(decodeURI(u));
  } catch {
    return encodeURI(u);
  }
}

async function crawl(): Promise<Map<string, Set<string>>> {
  const files = new Map<string, Set<string>>();
  const seen = new Set<string>();
  const queue: [string, number][] = START_PAGES.map((p) => [p, 0]);
  const skip = /comunicacion|institucional|politicas-y-gestion|tramites|sites\/|themes\/|ayudanos|buscador|\.(css|js|ico|png|jpe?g|pdf|zip)$/i;
  while (queue.length && seen.size < MAX_PAGES) {
    const [p, depth] = queue.shift()!;
    if (seen.has(p)) continue;
    seen.add(p);
    let html = "";
    try {
      const res = await get(BASE + p);
      if (!res.ok) continue;
      html = await res.text();
    } catch {
      continue;
    }
    for (const m of html.matchAll(/href="([^"]+)"/g)) {
      let h = m[1]!.replace(/&amp;/g, "&");
      if (/ine\.gub\.uy\/documents\/.+\.(xlsx?)(\?|$)/i.test(h)) {
        const url = canonicalUrl(h.split("?")[0]!);
        const set = files.get(url) ?? new Set<string>();
        set.add(p);
        files.set(url, set);
        continue;
      }
      if (h.startsWith(BASE)) h = h.slice(BASE.length);
      if (h.startsWith("/instituto-nacional-estadistica/") && !skip.test(h) && depth < 3) {
        queue.push([h.split("#")[0]!.split("?")[0]!, depth + 1]);
      }
    }
    await sleep(PAUSE_MS);
  }
  for (const s of SEEDS) {
    const url = canonicalUrl(s.url);
    const set = files.get(url) ?? new Set<string>();
    set.add(s.page);
    files.set(url, set);
  }
  console.error(`crawled ${seen.size} pages, ${files.size} spreadsheets`);
  return files;
}

/** The most specific page a file is linked from (the INE home page links a few of everything). */
function bestPage(pages: Set<string>): string {
  return [...pages].sort((a, b) => b.length - a.length)[0]!;
}

function ruleFor(url: string, page: string): OperationRule | null {
  const decoded = decodeURI(url);
  for (const r of OPERATIONS) if (r.file?.test(decoded)) return r;
  for (const r of OPERATIONS) if (r.pageMatch?.test(page)) return r;
  return null;
}

const numericId = (s: string, digits: number) => parseInt(crypto.createHash("sha1").update(s).digest("hex").slice(0, 8), 16) % 10 ** digits;

async function download(url: string): Promise<{ status: number; body?: Buffer }> {
  const key = crypto.createHash("sha1").update(url).digest("hex").slice(0, 16);
  if (cacheDir) {
    const f = path.join(cacheDir, key);
    if (fs.existsSync(f)) return { status: 200, body: fs.readFileSync(f) };
  }
  const res = await get(url);
  if (!res.ok) return { status: res.status };
  const body = Buffer.from(await res.arrayBuffer());
  if (cacheDir) {
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(path.join(cacheDir, key), body);
  }
  return { status: res.status, body };
}

/** A readable table name from the title lines INE prints above the data. */
export function tableName(notes: string[], file: string): string {
  const useful = notes.filter(
    (n) => !/^(fuente|per[ií]odo|nota|\(\d+\)|\*|elaborad|cifras|los datos|base\b)/i.test(n) && n.length <= 160 && !/^\d/.test(n),
  );
  const title = useful.slice(0, 3).join(" · ");
  const base = notes.find((n) => /^base\b/i.test(n));
  const out = [title, base].filter(Boolean).join(" · ");
  return out || file.replace(/\.(xlsx?|csv)$/i, "");
}

async function main() {
  const files = await crawl();
  const opsByCode = new Map<string, CatalogOperation>();
  const tables: CatalogTable[] = [];
  const usedIds = new Set<number>();

  const opFor = (rule: OperationRule | null, page: string): CatalogOperation => {
    const code = rule?.code ?? `PAG-${page.split("/").filter(Boolean).pop()!.slice(0, 40).toUpperCase()}`;
    let op = opsByCode.get(code);
    if (!op) {
      op = {
        Id: rule ? 100 + OPERATIONS.indexOf(rule) : 500 + numericId(code, 3),
        Codigo: code,
        Nombre: rule?.name ?? `Publicaciones de ${page.split("/").pop()}`,
        Descripcion: rule?.description ?? "Planillas publicadas por el INE en esta página.",
        Url: rule?.page ?? BASE + page,
        Tablas: 0,
        Disponibles: 0,
      };
      opsByCode.set(code, op);
    }
    return op;
  };

  let i = 0;
  for (const [url, pages] of files) {
    i++;
    const page = bestPage(pages);
    const rule = ruleFor(url, page);
    const op = opFor(rule, page);
    const file = decodeURI(url.split("/").pop()!);
    let id = numericId(url, 7);
    while (usedIds.has(id)) id = (id + 1) % 1e7;
    usedIds.add(id);
    const t: CatalogTable = { Id: id, Operacion: op.Id, Nombre: file, Archivo: file, Url: url, Pagina: BASE + page, Estado: "pendiente" };
    try {
      const { status, body } = await download(url);
      if (!body) {
        t.Motivo = `el INE devuelve HTTP ${status} para este archivo`;
      } else {
        const parsed = parseBuffer(body);
        t.Nombre = tableName(parsed.notes, file);
        if (parsed.series.length) {
          t.Estado = "disponible";
          t.Periodicidad = parsed.frequency === "mixed" ? "Varias" : FREQ_LABEL[parsed.frequency];
          t.Desde = parsed.first;
          t.Hasta = parsed.last;
          t.Variables = parsed.groups.map((g) => `${g.Nombre} (${g.values.length})`);
          t.Series = parsed.series.length;
        } else {
          t.Motivo = "planilla sin serie temporal reconocible (diccionario, codificador o cuadro de un solo período)";
        }
      }
    } catch (err) {
      t.Motivo = `no se pudo leer: ${err instanceof Error ? err.message : String(err)}`;
    }
    op.Tablas++;
    if (t.Estado === "disponible") op.Disponibles++;
    tables.push(t);
    if (i % 25 === 0) console.error(`${i}/${files.size}`);
    if (!cacheDir) await sleep(PAUSE_MS);
  }

  const operations = [...opsByCode.values()].sort((a, b) => a.Id - b.Id);
  tables.sort((a, b) => a.Operacion - b.Operacion || a.Archivo.localeCompare(b.Archivo));
  const catalog: Catalog = { generado: new Date().toISOString(), operations, tables };
  fs.mkdirSync(path.join(ROOT, "catalog"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "catalog", "catalog.json"), JSON.stringify(catalog, null, 1) + "\n");
  fs.writeFileSync(path.join(ROOT, "Resources", "Catalogo.md"), markdown(catalog));
  const ok = tables.filter((t) => t.Estado === "disponible").length;
  console.error(`operations=${operations.length} tables=${tables.length} disponibles=${ok}`);
}

function markdown(c: Catalog): string {
  const ok = c.tables.filter((t) => t.Estado === "disponible").length;
  const lines = [
    "# Catálogo de operaciones del INE Uruguay",
    "",
    `Generado el ${c.generado.slice(0, 10)} con \`npm run catalog\`. **${c.operations.length}** operaciones, **${c.tables.length}** planillas publicadas, **${ok}** legibles de punta a punta hoy; el resto queda listado con el motivo.`,
    "",
    "| Id | Código | Operación | Tablas | Disponibles |",
    "| --- | --- | --- | ---: | ---: |",
    ...c.operations.map((o) => `| ${o.Id} | \`${o.Codigo}\` | [${o.Nombre}](${o.Url}) | ${o.Tablas} | ${o.Disponibles} |`),
    "",
    "## Tablas disponibles",
    "",
    "| Operación | Tabla | Período | Periodicidad |",
    "| --- | --- | --- | --- |",
    ...c.tables
      .filter((t) => t.Estado === "disponible")
      .map((t) => {
        const op = c.operations.find((o) => o.Id === t.Operacion)!;
        return `| \`${op.Codigo}\` | [${t.Nombre.replace(/\|/g, "/").slice(0, 120)}](${t.Url}) | ${t.Desde ?? ""} – ${t.Hasta ?? ""} | ${t.Periodicidad ?? ""} |`;
      }),
    "",
    "## Pendientes",
    "",
    ...c.tables
      .filter((t) => t.Estado === "pendiente")
      .map((t) => `- \`${c.operations.find((o) => o.Id === t.Operacion)!.Codigo}\` [${t.Archivo}](${t.Url}): ${t.Motivo}`),
    "",
  ];
  return lines.join("\n");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
