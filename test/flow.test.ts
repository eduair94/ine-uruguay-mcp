import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { describe, expect, it } from "vitest";
import { SessionStore } from "../src/state.js";
import { INE_TOOLS, registerIneTools } from "../src/tools.js";
import { fakeCatalog, fakeSource } from "./helpers.js";

async function connect(opts: { sessions?: SessionStore; key?: string } = {}) {
  const server = new McpServer({ name: "t", version: "0" });
  const source = fakeSource();
  const sessions = opts.sessions ?? new SessionStore();
  registerIneTools(server, { catalog: fakeCatalog(), source, sessions, sessionKey: () => opts.key });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(b);
  const client = new Client({ name: "c", version: "0" });
  await client.connect(a);
  const call = async (name: string, args: Record<string, unknown>) => {
    const res = (await client.callTool({ name, arguments: args })) as { content: { text: string }[] };
    return JSON.parse(res.content[0]!.text);
  };
  return { client, call, source };
}

describe("five tools", () => {
  it("lists exactly the five INE tools, all read-only", async () => {
    const { client } = await connect();
    const tools = (await client.listTools()).tools;
    expect(tools.map((t) => t.name)).toEqual([...INE_TOOLS]);
    for (const t of tools) expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
  });

  it("step 1 searches name and description and returns the usage rules", async () => {
    const { call } = await connect();
    const r = await call("ine_select_operation", { queries: ["desempleo"] });
    expect(r.operations.map((o: { Codigo: string }) => o.Codigo)).toEqual(["ECH-AED"]);
    expect(r.usage_rules).toContain("BLOCKED");
  });
});

describe("enforced order", () => {
  it("blocks an unknown operation", async () => {
    const { call } = await connect();
    const r = await call("ine_select_multiple_tables", { requests: [{ operation_id: "PBI" }] });
    expect(r.results[0].error).toMatch(/^BLOCKED/);
  });

  it("blocks steps 3, 4 and 5 until the previous ones ran for that table", async () => {
    const { call } = await connect();
    const s3 = await call("ine_select_multiple_table_groups", { table_ids: ["1111111"] });
    expect(s3.results[0]).toMatchObject({ required_step: 2 });
    await call("ine_select_multiple_tables", { requests: [{ operation_id: "IPC" }] });
    const s4 = await call("ine_select_multiple_values", { requests: [{ table_id: "1111111", group_id: "1" }] });
    expect(s4.results[0]).toMatchObject({ required_step: 3 });
    await call("ine_select_multiple_table_groups", { table_ids: ["1111111"] });
    const s5 = await call("ine_select_multiple_table_data", { requests: [{ table_id: "1111111", tv: ["1:1"] }] });
    expect(s5.results[0]).toMatchObject({ required_step: 4 });
  });

  it("never returns pending tables and counts them", async () => {
    const { call } = await connect();
    const r = await call("ine_select_multiple_tables", { requests: [{ operation_id: "100" }] });
    expect(r.results[0].tables.map((t: { Id: string }) => t.Id)).toEqual(["1111111"]);
    expect(r.results[0].pendientes).toBe(1);
  });

  it("runs the whole flow and returns the latest period with its source", async () => {
    const { call } = await connect();
    await call("ine_select_operation", { queries: ["IPC"] });
    await call("ine_select_multiple_tables", { requests: [{ operation_id: "IPC" }] });
    const g = await call("ine_select_multiple_table_groups", { table_ids: ["1111111"] });
    expect(g.results[0].groups).toEqual([{ Id: 1, Nombre: "Serie", Valores: 3 }]);
    const v = await call("ine_select_multiple_values", { requests: [{ table_id: "1111111", group_id: "1", queries: ["índice"] }] });
    expect(v.results[0].values).toEqual([{ Id: 1, FK_Variable: 1, Nombre: "Número - Índice" }]);
    const data = await call("ine_select_multiple_table_data", { requests: [{ table_id: "1111111", tv: ["1:1"] }] });
    const res = data.results[0];
    expect(res.applied_period).toMatch(/nult=1/);
    expect(res.series).toHaveLength(1);
    expect(res.series[0].observaciones).toHaveLength(1);
    expect(res.series[0].observaciones[0].periodo).toBe("2026-10");
    expect(res.source).toMatchObject({ operation: { Codigo: "IPC" }, table: { url: "https://example.org/ipc.xlsx" }, applied_filters: ["1:1"] });
    expect(data.response_reminder).toMatch(/source/);
  });

  it("rejects malformed filters and values no step returned", async () => {
    const { call } = await connect();
    await call("ine_select_multiple_tables", { requests: [{ operation_id: "IPC" }] });
    await call("ine_select_multiple_table_groups", { table_ids: ["1111111"] });
    await call("ine_select_multiple_values", { requests: [{ table_id: "1111111", group_id: "1", queries: ["índice"] }] });
    const bad = await call("ine_select_multiple_table_data", { requests: [{ table_id: "1111111", tv: ["Serie=1"] }] });
    expect(bad.results[0].error).toMatch(/^BLOCKED: Filter/);
    const unseen = await call("ine_select_multiple_table_data", { requests: [{ table_id: "1111111", tv: ["1:2"] }] });
    expect(unseen.results[0].error).toMatch(/^BLOCKED: .*value '2'/);
  });

  it("applies a date range and nult", async () => {
    const { call } = await connect();
    await call("ine_select_multiple_tables", { requests: [{ operation_id: "IPC" }] });
    await call("ine_select_multiple_table_groups", { table_ids: ["1111111"] });
    await call("ine_select_multiple_values", { requests: [{ table_id: "1111111", group_id: "1" }] });
    const range = await call("ine_select_multiple_table_data", { requests: [{ table_id: "1111111", tv: ["1:1"], date: "20260101:20260331" }] });
    expect(range.results[0].series[0].observaciones.map((o: { periodo: string }) => o.periodo)).toEqual(["2026-01", "2026-02", "2026-03"]);
    const last3 = await call("ine_select_multiple_table_data", { requests: [{ table_id: "1111111", tv: ["1:"], nult: 3 }] });
    expect(last3.results[0].series).toHaveLength(3);
    expect(last3.results[0].series[0].observaciones).toHaveLength(3);
  });

  it("keeps one session's progress from unlocking another's", async () => {
    const sessions = new SessionStore();
    const a = await connect({ sessions, key: "a" });
    const b = await connect({ sessions, key: "b" });
    await a.call("ine_select_multiple_tables", { requests: [{ operation_id: "IPC" }] });
    expect((await a.call("ine_select_multiple_table_groups", { table_ids: ["1111111"] })).results[0].groups).toBeTruthy();
    expect((await b.call("ine_select_multiple_table_groups", { table_ids: ["1111111"] })).results[0].required_step).toBe(2);
  });

  it("shares progress across server instances of the same session (stateless HTTP hosts)", async () => {
    const sessions = new SessionStore();
    const first = await connect({ sessions, key: "chat-1" });
    await first.call("ine_select_multiple_tables", { requests: [{ operation_id: "IPC" }] });
    const second = await connect({ sessions, key: "chat-1" });
    expect((await second.call("ine_select_multiple_table_groups", { table_ids: ["1111111"] })).results[0].groups).toBeTruthy();
  });
});
