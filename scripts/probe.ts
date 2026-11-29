// Runs the generic reader over a folder of downloaded INE workbooks and reports what it read.
// Usage: tsx scripts/probe.ts <dir-with-index.json> [filter]
import fs from "node:fs";
import path from "node:path";
import { parseBuffer } from "../src/sheet/parse.js";

const dir = process.argv[2]!;
const filter = process.argv[3];
const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8")) as { url: string; file: string; status: number; page: string }[];
let ok = 0, fail = 0;
const rows: string[] = [];
for (const f of index) {
  if (f.status !== 200) continue;
  if (filter && !f.url.includes(filter) && !f.page.includes(filter)) continue;
  const name = decodeURIComponent(f.url.split("/").pop()!);
  try {
    const t = parseBuffer(fs.readFileSync(path.join(dir, f.file)));
    const obs = t.series.reduce((a, s) => a + s.observaciones.length, 0);
    if (t.series.length) ok++; else fail++;
    rows.push(`${t.series.length ? "OK  " : "FAIL"} ${f.file} ${name.slice(0, 60).padEnd(60)} s=${t.series.length} obs=${obs} ${t.frequency} ${t.first}..${t.last} g=[${t.groups.map((g) => `${g.Nombre}:${g.values.length}`).join(",")}] ${t.sheets.map((s) => `${s.name.slice(0, 15)}:${s.layout ?? "-"}`).join(" ")}`);
  } catch (e) {
    fail++;
    rows.push(`ERR  ${f.file} ${name} ${(e as Error).message}`);
  }
}
console.log(rows.join("\n"));
console.log(`\nok=${ok} fail=${fail}`);
