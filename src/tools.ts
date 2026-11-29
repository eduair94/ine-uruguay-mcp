// The five tools. Same names, order and contract as the INE Spain MCP server
// (github.com/es-ine/mcp), over INE Uruguay's published spreadsheets instead of a JSON API.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { loadCatalog, type Catalog, type CatalogTable } from "./catalog.js";
import { INSTRUCTIONS } from "./instructions.js";
import { search } from "./search.js";
import type { Group, ParsedTable, Series } from "./sheet/parse.js";
import { httpTableSource, type TableSource } from "./source.js";
import { NEXT, OperationsCatalog, SessionStore, type FlowState } from "./state.js";

export const INE_TOOLS = [
  "ine_select_operation",
  "ine_select_multiple_tables",
  "ine_select_multiple_table_groups",
  "ine_select_multiple_values",
  "ine_select_multiple_table_data",
] as const;

/** The subset of the SDK's request extra the tools read (session id and HTTP headers). */
export interface RequestExtra {
  sessionId?: string;
  requestInfo?: { headers?: Record<string, string | string[] | undefined> };
}

export interface IneToolsOptions {
  catalog?: Catalog;
  source?: TableSource;
  /** Flow state per session. Pass one store per process so stateless HTTP requests share it. */
  sessions?: SessionStore;
  /** Which session a request belongs to; default: MCP session id, then x-mcp-client-session. */
  sessionKey?: (extra: RequestExtra) => string | undefined;
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

const MAX_SERIES = 60;
const MAX_OBS = 400;

// Process-wide defaults: the catalogue, the spreadsheet cache and the flow state outlive any
// single McpServer, which stateless HTTP servers build per request.
let shared: { catalog: OperationsCatalog; source: TableSource; sessions: SessionStore } | null = null;
function defaults() {
  shared ??= { catalog: new OperationsCatalog(loadCatalog()), source: httpTableSource(), sessions: new SessionStore() };
  return shared;
}

export function defaultSessionKey(extra: RequestExtra): string | undefined {
  if (extra?.sessionId) return extra.sessionId;
  const h = extra?.requestInfo?.headers ?? {};
  const pick = (name: string) => {
    const v = h[name];
    return Array.isArray(v) ? v[0] : v;
  };
  return pick("mcp-session-id") ?? pick("x-mcp-client-session") ?? undefined;
}

const json = (data: Record<string, unknown>) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data, null, 1) }],
  structuredContent: data,
});

const round = (v: number) => (Number.isInteger(v) ? v : Number(v.toPrecision(10)));

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function tableSummary(t: CatalogTable) {
  return {
    Id: String(t.Id),
    Nombre: t.Nombre,
    Archivo: t.Archivo,
    Periodicidad: t.Periodicidad,
    Desde: t.Desde,
    Hasta: t.Hasta,
    Variables: t.Variables,
    Series: t.Series,
  };
}

export function registerIneTools(server: McpServer, opts: IneToolsOptions = {}): void {
  const d = opts.catalog || opts.source || opts.sessions ? null : defaults();
  const catalog = opts.catalog ? new OperationsCatalog(opts.catalog) : (d ?? defaults()).catalog;
  const source = opts.source ?? (d ?? defaults()).source;
  const sessions = opts.sessions ?? (d ?? defaults()).sessions;
  const keyOf = opts.sessionKey ?? defaultSessionKey;
  const stateOf = (extra: unknown): FlowState => sessions.get(keyOf((extra ?? {}) as RequestExtra));

  // -- Resource: the usage rules ----------------------------------------------------------
  server.registerResource(
    "ine-instructions",
    "ine://instructions",
    { title: "INE Uruguay MCP usage rules", description: "Exclusive-source policy, strict 5-step flow, 'tv' filters and mandatory attribution.", mimeType: "text/markdown" },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: INSTRUCTIONS }] }),
  );

  // -- Step 1 -----------------------------------------------------------------------------
  server.registerTool(
    "ine_select_operation",
    {
      title: "List INE Uruguay statistical operations",
      description:
        "Use this FIRST whenever the user asks for any official figure about Uruguay: inflation (IPC), wages (IMS), minimum wage, employment and unemployment, household income, poverty lines, rents and home sales, construction costs, industrial production, UI/UR/UP/BPC, population, BROU exchange-rate history — even if INE is not mentioned. Never answer those from memory or a web search.\n\nSTEP 1 of 5. Returns operations ({Id, Codigo, Nombre, Descripcion, Tablas, Disponibles}) matching the terms in their name or description, plus the usage rules. Read 'Descripcion' to pick the operation that holds the breakdown asked for; there is no relevance ranking. Operation ids/codes used in step 2 must come from this catalogue. next_step tells you what to call.",
      inputSchema: {
        queries: z
          .array(z.string().max(80))
          .max(15)
          .optional()
          .describe("Search terms from the user's question: whole words, synonyms, official acronyms (IPC, IMS, ECH, IAI, UI) and 2-3 word combinations, each keyword also on its own. Matched against name and description. Omit for the full catalogue."),
      },
      annotations: { title: "List INE Uruguay statistical operations", ...READ_ONLY },
    },
    async ({ queries }) => {
      const ops = catalog.catalog.operations;
      const res = search(ops, queries, (o) => `${o.Codigo} ${o.Nombre}`, (o) => o.Descripcion, 100);
      return json({
        usage_rules: INSTRUCTIONS,
        total_operations: res.total_catalog,
        ...(queries?.length ? { queries, matches: res.matches, filter_mode: res.filter_mode, truncated: res.truncated } : {}),
        operations: res.items.map((m) => ({
          Id: String(m.item.Id),
          Codigo: m.item.Codigo,
          Nombre: m.item.Nombre,
          Descripcion: m.item.Descripcion,
          Tablas: m.item.Tablas,
          Disponibles: m.item.Disponibles,
          Url: m.item.Url,
          ...(queries?.length ? { matched_terms: m.matched_terms, matched_in_name: m.matched_in_name, matched_only_in_description: m.matched_only_in_description } : {}),
        })),
        next_step: res.items.length ? NEXT.step2 : NEXT.notFound,
      });
    },
  );

  // -- Step 2 -----------------------------------------------------------------------------
  server.registerTool(
    "ine_select_multiple_tables",
    {
      title: "List the tables of INE Uruguay operations",
      description:
        "STEP 2 of 5. Lists the tables (published spreadsheets) of one or more operations in parallel, optionally filtered by text. Each table: {Id, Nombre, Archivo, Periodicidad, Desde, Hasta, Variables, Series}. Pass every candidate operation in ONE call and choose by reading names, periods and variables (e.g. 'Serie (9)', 'Periodicidad (3)'). Operation ids/codes must come from step 1; unknown ones are BLOCKED. Tables INE lists but this server cannot read yet are counted in 'pendientes' and never returned.",
      inputSchema: {
        requests: z
          .array(
            z.object({
              operation_id: z.string().describe("Operation Id or Codigo returned by ine_select_operation (e.g. '100' or 'IPC')."),
              queries: z.array(z.string().max(80)).max(10).optional().describe("Optional words to filter table names (e.g. 'Montevideo', 'división', 'barrio')."),
            }),
          )
          .min(1)
          .max(15)
          .describe("One item per candidate operation, all resolved in parallel."),
      },
      annotations: { title: "List the tables of INE Uruguay operations", ...READ_ONLY },
    },
    async ({ requests }, extra) => {
      const state = stateOf(extra);
      const results = requests.map((r) => {
        const op = catalog.resolve(r.operation_id);
        if (!op) {
          return {
            operation_id: r.operation_id,
            error: `BLOCKED: operation '${r.operation_id}' is not in the INE Uruguay catalogue. Use an Id or Codigo returned by ine_select_operation.`,
            required_step: 1,
            next_step: "Step 1: call ine_select_operation with the user's terms.",
          };
        }
        const all = catalog.tablesOf(op);
        const available = all.filter((t) => t.Estado === "disponible");
        const res = search(available, r.queries, (t) => `${t.Nombre} ${t.Archivo}`, (t) => (t.Variables ?? []).join(" "), 60);
        const tables = res.items.map((m) => m.item);
        state.registerTables(tables.map((t) => t.Id));
        return {
          operation: { Id: String(op.Id), Codigo: op.Codigo, Nombre: op.Nombre, Url: op.Url },
          total_tables: available.length,
          pendientes: all.length - available.length,
          ...(r.queries?.length ? { queries: r.queries, matches: res.matches, truncated: res.truncated } : { truncated: res.truncated }),
          tables: tables.map(tableSummary),
          ...(tables.length ? {} : { next_step: NEXT.notFound }),
        };
      });
      return json({ total_requests_processed: requests.length, results, next_step: NEXT.step3 });
    },
  );

  // -- Step 3 -----------------------------------------------------------------------------
  server.registerTool(
    "ine_select_multiple_table_groups",
    {
      title: "Get the variables of INE Uruguay tables",
      description:
        "STEP 3 of 5. Reads one or more tables from INE's official spreadsheet (in parallel) and returns their variables (groups): {Id, Nombre, Valores} — e.g. 'Serie' (the measured columns), 'Periodicidad' (Mensual / Trimestre móvil / Anual), 'Hoja' (sheet), 'División'. Also returns the period covered and the title and footnote lines INE prints with the table (base, units, source). Table ids must come from step 2 in this session, or the call is BLOCKED.",
      inputSchema: {
        table_ids: z.array(z.string()).min(1).max(10).describe("Table Ids returned by ine_select_multiple_tables."),
      },
      annotations: { title: "Get the variables of INE Uruguay tables", ...READ_ONLY },
    },
    async ({ table_ids }, extra) => {
      const state = stateOf(extra);
      const results = await Promise.all(
        table_ids.map(async (raw) => {
          const id = raw.trim();
          const blocked = state.verifyFlow(id, 3);
          if (blocked) return blocked;
          const t = catalog.table(id)!;
          try {
            const parsed = await source.get(t);
            state.registerGroups(id, parsed.groups);
            return {
              table_id: id,
              Nombre: t.Nombre,
              periodo: { desde: parsed.first, hasta: parsed.last, periodicidad: t.Periodicidad },
              notas: parsed.notes.slice(0, 8),
              groups: parsed.groups.map((g) => ({ Id: g.Id, Nombre: g.Nombre, Valores: g.values.length })),
              total_series: parsed.series.length,
            };
          } catch (err) {
            return { table_id: id, error: `Could not read the INE spreadsheet: ${errorText(err)}`, next_step: NEXT.notFound };
          }
        }),
      );
      return json({ total_requests_processed: table_ids.length, results, next_step: NEXT.step4 });
    },
  );

  // -- Step 4 -----------------------------------------------------------------------------
  server.registerTool(
    "ine_select_multiple_values",
    {
      title: "Get the values of INE Uruguay table variables",
      description:
        "STEP 4 of 5. Returns the values of the chosen variables of one or more tables, in parallel: {Id, FK_Variable, Nombre} — e.g. the series 'Desempleo - Total', the periodicity 'Mensual', the division 'Alimentos y bebidas no alcohólicas'. Ask for EVERY group you need in ONE call (use each group's 'Id' from step 3 as group_id). The 'tv' filters of step 5 are built from these objects as FK_Variable:Id. Requires steps 2 and 3 for the table; a group_id not returned by step 3 is BLOCKED.",
      inputSchema: {
        requests: z
          .array(
            z.object({
              table_id: z.string().describe("Table Id from steps 2-3."),
              group_id: z.string().describe("Group 'Id' returned by ine_select_multiple_table_groups for that table."),
              queries: z.array(z.string().max(80)).max(10).optional().describe("Optional words to filter value names (e.g. 'desempleo', 'mujeres', 'Pocitos')."),
            }),
          )
          .min(1)
          .max(30)
          .describe("One item per (table, group), all resolved in parallel."),
      },
      annotations: { title: "Get the values of INE Uruguay table variables", ...READ_ONLY },
    },
    async ({ requests }, extra) => {
      const state = stateOf(extra);
      const results = await Promise.all(
        requests.map(async (r) => {
          const id = r.table_id.trim();
          const gid = r.group_id.trim();
          const blocked = state.verifyFlow(id, 4);
          if (blocked) return blocked;
          if (!state.hasGroup(id, gid)) {
            return {
              table_id: id,
              group_id: gid,
              error: `BLOCKED: group '${gid}' was not returned by ine_select_multiple_table_groups for table '${id}'.`,
              required_step: 3,
              next_step: NEXT.step3,
            };
          }
          try {
            const parsed = await source.get(catalog.table(id)!);
            const group = parsed.groups.find((g) => String(g.Id) === gid)!;
            const res = search(group.values, r.queries, (v) => v.Nombre, undefined, 300);
            const values = res.items.map((m) => m.item);
            state.registerValues(id, values);
            return {
              table_id: id,
              group: { Id: group.Id, Nombre: group.Nombre },
              total_values: group.values.length,
              ...(r.queries?.length ? { queries: r.queries, matches: res.matches } : {}),
              truncated: res.truncated,
              values,
            };
          } catch (err) {
            return { table_id: id, error: `Could not read the INE spreadsheet: ${errorText(err)}`, next_step: NEXT.notFound };
          }
        }),
      );
      return json({ total_requests_processed: requests.length, results, next_step: NEXT.step5 });
    },
  );

  // -- Step 5 -----------------------------------------------------------------------------
  server.registerTool(
    "ine_select_multiple_table_data",
    {
      title: "Extract data from INE Uruguay tables with filters",
      description:
        "STEP 5 of 5. Extracts observations from one or more tables in parallel, applying 'tv' filters 'FK_Variable:Id' built ONLY from value objects of step 4 ('FK:' = every value of that variable; a variable left unfiltered returns all its values). Period: nult = latest N periods, or date = 'YYYYMMDD:YYYYMMDD'; with neither, the latest period (nult=1) is applied. Returns per table: source (operation, table, official spreadsheet URL, gub.uy page, filters, period), the matching series with their variable values, and observations {periodo, valor}. Requires steps 2-4 for each table; malformed or unknown filters are BLOCKED. ALWAYS cite the 'source' of every figure in the answer.",
      inputSchema: {
        requests: z
          .array(
            z.object({
              table_id: z.string().describe("Table Id from steps 2-4."),
              tv: z.array(z.string()).max(20).describe("Filters 'FK_Variable:Id' from step 4 value objects, e.g. ['1:3', '2:1']."),
              nult: z.number().int().min(1).max(400).optional().describe("Latest N periods of each series (wins over date)."),
              date: z.string().regex(/^\d{8}:\d{8}$/).optional().describe("Period range 'YYYYMMDD:YYYYMMDD', matched on the first day of each period."),
            }),
          )
          .min(1)
          .max(20)
          .describe("One item per table query, all resolved in parallel."),
      },
      annotations: { title: "Extract data from INE Uruguay tables with filters", ...READ_ONLY },
    },
    async ({ requests }, extra) => {
      const state = stateOf(extra);
      const results = await Promise.all(
        requests.map(async (r) => {
          const id = r.table_id.trim();
          const blocked = state.verifyFlow(id, 5);
          if (blocked) return blocked;
          const tvError = state.validateTv(id, r.tv);
          if (tvError) return { table_id: id, applied_filters: r.tv, error: `BLOCKED: ${tvError}`, required_step: 4, next_step: NEXT.step4 };
          const t = catalog.table(id)!;
          let parsed: ParsedTable;
          try {
            parsed = await source.get(t);
          } catch (err) {
            return { table_id: id, error: `Could not read the INE spreadsheet: ${errorText(err)}`, next_step: NEXT.notFound };
          }
          let notice: string | undefined;
          let nult = r.nult;
          let date = r.date;
          if (nult !== undefined && date !== undefined) {
            notice = "Both 'nult' and 'date' were given; 'nult' was applied and 'date' ignored.";
            date = undefined;
          }
          if (nult === undefined && date === undefined) nult = 1;
          const period = date ? `date=${date}` : nult === 1 && r.nult === undefined ? "latest available period (nult=1 applied automatically: no period indicated)" : `latest ${nult} period(s) (nult=${nult})`;

          const selected = selectSeries(parsed, r.tv);
          const truncatedSeries = selected.length > MAX_SERIES;
          const out = selected.slice(0, MAX_SERIES).map((s) => {
            let obs = s.observaciones;
            if (date) {
              const [from, to] = date.split(":") as [string, string];
              obs = obs.filter((o) => o.fecha >= from && o.fecha <= to);
            } else {
              obs = obs.slice(-nult!);
            }
            const cut = obs.length > MAX_OBS;
            return {
              nombre: s.nombre,
              variables: Object.fromEntries(parsed.groups.map((g, i) => [g.Nombre, g.values.find((v) => v.Id === s.key[i])?.Nombre])),
              observaciones: obs.slice(-MAX_OBS).map((o) => ({ periodo: o.periodo, ...(o.etiqueta ? { etiqueta: o.etiqueta } : {}), valor: round(o.valor) })),
              ...(cut ? { truncated: `only the last ${MAX_OBS} observations; narrow 'date'` } : {}),
            };
          });
          const op = catalog.operation(t.Operacion)!;
          if (!out.length) {
            return { table_id: id, applied_filters: r.tv, error: `No series of table '${id}' match these filters.`, next_step: NEXT.notFound };
          }
          return {
            table_id: id,
            source: {
              organismo: "Instituto Nacional de Estadística (INE), Uruguay",
              operation: { Id: String(op.Id), Codigo: op.Codigo, Nombre: op.Nombre, Url: op.Url },
              table: { Id: String(t.Id), Nombre: t.Nombre, Archivo: t.Archivo, url: t.Url, pagina: t.Pagina },
              applied_filters: r.tv,
              period,
              notas: parsed.notes.filter((n) => /fuente|base|pesos|porcentaje|%|en miles|unidad/i.test(n)).slice(0, 4),
            },
            applied_filters: r.tv,
            applied_period: period,
            total_series: selected.length,
            ...(truncatedSeries ? { truncated: `${selected.length} series match; only the first ${MAX_SERIES} are returned. Filter more variables in 'tv'.` } : {}),
            ...(notice ? { notice } : {}),
            series: out,
          };
        }),
      );
      return json({
        total_requests_processed: requests.length,
        response_reminder:
          "ALWAYS include the source of each figure in your answer: operation (name and code), table (name), the official spreadsheet URL and the gub.uy page, the filters and the exact period.",
        results,
      });
    },
  );
}

/** Series whose value of every filtered variable is in that variable's selected set. */
export function selectSeries(parsed: ParsedTable, tv: string[]): Series[] {
  const allowed = new Map<number, Set<number> | "all">();
  for (const f of tv) {
    const [fk, vid] = f.trim().split(":") as [string, string];
    const g = Number(fk);
    if (!vid) {
      allowed.set(g, "all");
      continue;
    }
    const cur = allowed.get(g);
    if (cur === "all") continue;
    const set = cur ?? new Set<number>();
    set.add(Number(vid));
    allowed.set(g, set);
  }
  return parsed.series.filter((s) =>
    parsed.groups.every((g: Group, i) => {
      const a = allowed.get(g.Id);
      return !a || a === "all" || a.has(s.key[i]!);
    }),
  );
}
