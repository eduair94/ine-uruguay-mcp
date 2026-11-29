import fs from "node:fs";
import { parseBuffer } from "../src/sheet/parse.js";
const t = parseBuffer(fs.readFileSync(process.argv[2]!));
console.log("groups:", t.groups.map((g) => `${g.Nombre}(${g.values.length}): ${g.values.slice(0, 6).map((v) => v.Nombre).join(" | ")}`).join("\n  "));
for (const s of t.series.slice(0, +(process.argv[3] ?? 6))) {
  const o = s.observaciones;
  console.log(`- ${s.nombre.slice(0, 110)} [${o.length}] ${o[0]?.periodo}=${o[0]?.valor} … ${o.at(-1)?.periodo}=${o.at(-1)?.valor}`);
}
console.log("notes:", t.notes.slice(0, 4).join(" / ").slice(0, 300));
