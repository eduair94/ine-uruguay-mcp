// Flow state and validation of the five-step INE workflow.
//
// The order is enforced in code, never only stated: each step is BLOCKED unless the previous
// ones were completed for the same table in the same MCP session, and every identifier must be
// one a previous step actually returned. Strict mode is always on.

import type { Catalog, CatalogOperation, CatalogTable } from "./catalog.js";
import type { Group, Value } from "./sheet/parse.js";

/** Format of a 'tv' filter: 'FK_Variable:Id', or 'FK_Variable:' for every value of the variable. */
export const TV_PATTERN = /^\d+:\d*$/;

export const DEFAULT_SESSION_KEY = "default";
export const MAX_SESSIONS = 2000;

export const NEXT = {
  step2: "Step 2: call ine_select_multiple_tables with the candidate operation Ids (all in ONE call) and choose the table by reading names, periods and variables.",
  step3: "Step 3: call ine_select_multiple_table_groups with the chosen table Id(s) to see the variables (groups) of each table.",
  step4: "Step 4: call ine_select_multiple_values (ONE call, every group you need) using each group's 'Id' as 'group_id'.",
  step5: "Step 5: call ine_select_multiple_table_data with 'tv' filters built as FK_Variable:Id from the value objects of step 4. Omit nult/date for the latest period.",
  notFound:
    "Do not invent data or search the web. Try other operations or tables with these tools first. If doubt remains, ask the user one or two questions whose only purpose is to refine the query, then search again. If the data still cannot be found, answer literally: No encuentro esa información en las planillas publicadas por el INE.",
} as const;

/** Registry of operations and tables, shared by every session (public, identical for all). */
export class OperationsCatalog {
  private readonly byId = new Map<string, CatalogOperation>();
  private readonly byCode = new Map<string, CatalogOperation>();
  private readonly tablesById = new Map<string, CatalogTable>();

  constructor(readonly catalog: Catalog) {
    for (const op of catalog.operations) {
      this.byId.set(String(op.Id), op);
      this.byCode.set(op.Codigo.toUpperCase(), op);
    }
    for (const t of catalog.tables) this.tablesById.set(String(t.Id), t);
  }

  /** An operation by numeric id or by code ('IPC', 'ECH-AED'); null when unknown. */
  resolve(idOrCode: string | number): CatalogOperation | null {
    const key = String(idOrCode).trim();
    return this.byId.get(key) ?? this.byCode.get(key.toUpperCase()) ?? null;
  }

  operation(id: number): CatalogOperation | undefined {
    return this.byId.get(String(id));
  }

  table(id: string | number): CatalogTable | undefined {
    return this.tablesById.get(String(id).trim());
  }

  tablesOf(op: CatalogOperation): CatalogTable[] {
    return this.catalog.tables.filter((t) => t.Operacion === op.Id);
  }
}

/** What one client has queried, used to verify adherence to the flow. One per session. */
export class FlowState {
  readonly tables = new Set<string>(); // returned by step 2
  readonly groups = new Map<string, Set<string>>(); // table -> group ids returned by step 3
  readonly values = new Map<string, { fks: Set<string>; pairs: Set<string> }>(); // table -> step 4

  registerTables(ids: (string | number)[]): void {
    for (const id of ids) this.tables.add(String(id));
  }

  registerGroups(tableId: string, groups: Group[]): void {
    const set = this.groups.get(tableId) ?? new Set<string>();
    for (const g of groups) set.add(String(g.Id));
    this.groups.set(tableId, set);
  }

  registerValues(tableId: string, values: Value[]): void {
    const reg = this.values.get(tableId) ?? { fks: new Set<string>(), pairs: new Set<string>() };
    for (const v of values) {
      reg.fks.add(String(v.FK_Variable));
      reg.pairs.add(`${v.FK_Variable}:${v.Id}`);
    }
    this.values.set(tableId, reg);
  }

  hasGroup(tableId: string, groupId: string): boolean {
    return this.groups.get(tableId)?.has(groupId) ?? false;
  }

  /** A BLOCKED error when a step before `current` is missing for the table; null when complete. */
  verifyFlow(tableId: string, current: number): Record<string, unknown> | null {
    const checks: [number, boolean, string, string, string][] = [
      [2, !this.tables.has(tableId), "ine_select_multiple_tables", "the table does not come from any table search in this session", NEXT.step2],
      [3, !this.groups.has(tableId), "ine_select_multiple_table_groups", "the variables (groups) of this table have not been queried", NEXT.step3],
      [4, !this.values.has(tableId), "ine_select_multiple_values", "the values of this table's variables have not been queried", NEXT.step4],
    ];
    for (const [step, missing, tool, reason, next] of checks) {
      if (step < current && missing) {
        return {
          table_id: tableId,
          error: `BLOCKED: cannot run step ${current} without completing step ${step} (${tool}) for table '${tableId}': ${reason}.`,
          required_step: step,
          next_step: next,
        };
      }
    }
    return null;
  }

  /** Format and existence of every 'tv' filter; an error message or null. */
  validateTv(tableId: string, tv: string[]): string | null {
    const reg = this.values.get(tableId);
    for (const raw of tv) {
      const f = raw.trim();
      if (!TV_PATTERN.test(f)) return `Filter '${raw}' does not match 'FK_Variable:Id' (e.g. '2:5', or '2:' for every value of variable 2).`;
      if (!reg) continue;
      const [fk, vid] = f.split(":") as [string, string];
      if (!reg.fks.has(fk)) {
        return `In filter '${f}', variable '${fk}' was not among the values queried in step 4 for table ${tableId}. Use the 'FK_Variable' field of a value object returned by ine_select_multiple_values.`;
      }
      if (vid && !reg.pairs.has(`${fk}:${vid}`)) {
        return `In filter '${f}', value '${vid}' does not exist for variable '${fk}' in table ${tableId}. Use an 'Id' returned by ine_select_multiple_values.`;
      }
    }
    return null;
  }
}

/** One FlowState per MCP session, least recently used evicted first. */
export class SessionStore {
  private readonly sessions = new Map<string, FlowState>();

  constructor(private readonly max = MAX_SESSIONS) {}

  get(key: string | undefined | null): FlowState {
    const k = key || DEFAULT_SESSION_KEY;
    let state = this.sessions.get(k);
    if (state) {
      this.sessions.delete(k);
    } else {
      state = new FlowState();
    }
    this.sessions.set(k, state);
    while (this.sessions.size > this.max) this.sessions.delete(this.sessions.keys().next().value!);
    return state;
  }

  get size(): number {
    return this.sessions.size;
  }
}
