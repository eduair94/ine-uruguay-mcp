// Live end-to-end check against INE Uruguay: the five steps for "unemployment, latest month",
// "inflation, last 12 months" and "minimum wage now". Usage: npm run smoke
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildServer } from "../src/server.js";

const server = buildServer();
const [a, b] = InMemoryTransport.createLinkedPair();
await server.connect(b);
const client = new Client({ name: "smoke", version: "0" });
await client.connect(a);
const call = async (name: string, args: Record<string, unknown>) => {
  const res = (await client.callTool({ name, arguments: args })) as { content: { text: string }[] };
  return JSON.parse(res.content[0]!.text);
};

async function ask(label: string, op: string, tableQuery: string[], valueQueries: Record<string, string[]>, extra: Record<string, unknown> = {}) {
  const ops = await call("ine_select_operation", { queries: [op] });
  const opId = ops.operations[0].Id;
  const tables = await call("ine_select_multiple_tables", { requests: [{ operation_id: opId, queries: tableQuery }] });
  const table = tables.results[0].tables[0];
  const groups = await call("ine_select_multiple_table_groups", { table_ids: [table.Id] });
  const gs = groups.results[0].groups as { Id: number; Nombre: string }[];
  const values = await call("ine_select_multiple_values", {
    requests: gs.map((g) => ({ table_id: table.Id, group_id: String(g.Id), ...(valueQueries[g.Nombre] ? { queries: valueQueries[g.Nombre] } : {}) })),
  });
  const tv = values.results.map((r: { values: { FK_Variable: number; Id: number }[] }) => `${r.values[0]!.FK_Variable}:${r.values[0]!.Id}`);
  const data = await call("ine_select_multiple_table_data", { requests: [{ table_id: table.Id, tv, ...extra }] });
  const res = data.results[0];
  if (res.error) throw new Error(`${label}: ${res.error}`);
  const s = res.series[0];
  console.log(`\n${label}\n  table: ${table.Nombre.slice(0, 90)}\n  series: ${s.nombre}\n  ${s.observaciones.map((o: { periodo: string; valor: number }) => `${o.periodo}=${o.valor}`).join("  ")}\n  source: ${res.source.table.url}`);
}

await ask("Desempleo, total país, último mes", "desempleo", ["desempleo"], { Serie: ["total país", "total"], Periodicidad: ["mensual"] });
await ask("IPC, variación 12 meses, último año", "IPC", ["variaciones"], { Serie: ["12 meses"] }, { nult: 12 });
await ask("Salario mínimo vigente", "salario mínimo", [], {});
await client.close();
