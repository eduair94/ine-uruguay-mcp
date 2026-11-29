<div align="center">

# INE Uruguay MCP

**Uruguay's official statistics, straight from the source, for any AI assistant.**

A [Model Context Protocol](https://modelcontextprotocol.io) server for the statistics of Uruguay's
**Instituto Nacional de Estadística (INE)**.

[Español](README.md) · **English**

[Live demo](https://cambio-uruguay.com/mcp-ine-uruguay) · [Catalogue](Resources/Catalogo.md)

</div>

---

Ask *"what was unemployment in October?"* or *"how much did CPI rise over the last 12 months?"*
and the assistant finds the statistical operation, picks the table, resolves the filters and
answers with the figures **and a link to the official INE spreadsheet** they came from.

| | |
| --- | --- |
| **Hosted endpoint** | `https://mcp.cambio-uruguay.com/mcp/ine` (Streamable HTTP, no auth) |
| **Local** | `npx -y ine-uruguay-mcp` (stdio) |
| **Coverage** | 40 operations, 341 published spreadsheets, **228 readable end to end** |
| **Data** | CPI since 1937, wages and minimum wage, employment and unemployment, household income, poverty lines, rents and home sales, construction costs, industry, producer prices, UI/UP/UR/BPC, BROU exchange rates since 2001, population projections to 2070 |

## Why

On 26 November 2026 [Spain's INE published its institutional MCP server](https://github.com/es-ine/mcp):
five tools called in order, each step validating what the previous one returned, every figure
with its source. **Uruguay's INE has no API for its published figures** — it publishes them as Excel workbooks on gub.uy (its ANDA catalogue has a REST API for metadata and microdata, not for the computed series). This
project copies the Spanish design as is (same tool names, same enforced order, same `BLOCKED`
errors, batch requests, mandatory `source`, latest period by default) and supplies the missing
API: a catalogue crawled from INE's site and a reader for the layouts its spreadsheets repeat,
including the moving quarters of the household survey.

Inspired by, not derived from, Spain's INE MCP (EUPL 1.2): a TypeScript reimplementation of the
same design over another source. Not an official INE Uruguay product.

## Connect

| Client | How |
| --- | --- |
| Claude Code | `claude mcp add --transport http ine-uruguay https://mcp.cambio-uruguay.com/mcp/ine` |
| Cursor | `{"mcpServers":{"ine-uruguay":{"url":"https://mcp.cambio-uruguay.com/mcp/ine"}}}` |
| VS Code | `{"servers":{"ine-uruguay":{"type":"http","url":"https://mcp.cambio-uruguay.com/mcp/ine"}}}` |
| Local stdio | `claude mcp add ine-uruguay -- npx -y ine-uruguay-mcp` |
| Your own HTTP | `MCP_TRANSPORT=http MCP_PORT=8790 node dist/index.js` (stateful, `mcp-session-id`) |
| Embed | `import { registerIneTools } from "ine-uruguay-mcp"; registerIneTools(server)` |

## The five tools

| Step | Tool | Accepted only if |
| --- | --- | --- |
| 1 | `ine_select_operation` | always (entry point) |
| 2 | `ine_select_multiple_tables` | the operation exists in the catalogue |
| 3 | `ine_select_multiple_table_groups` | the table came from step 2 in this session |
| 4 | `ine_select_multiple_values` | the table's variables were queried in step 3 |
| 5 | `ine_select_multiple_table_data` | steps 2–4 are done and every `tv` filter matches a step-4 value |

Without `nult` or `date`, step 5 returns the latest period. Every result carries `source`:
operation, table, official spreadsheet URL, gub.uy page, filters and period.

## Alternatives

See the [comparison in the Spanish README](README.md#alternativas): datosuruguay.com (REST API),
manusabbath-arch/mcp-uruguay and Ellweb3/uruguay-mcp (Python MCPs with BCU coverage),
the OKFN/AGESIC/CGU pilot, habla-con-tu-censo, econuy and two paid hosted MCPs. None reads INE's
published tables; several are better at what they do.

## Development

```bash
npm install && npm test   # period reader, spreadsheet layouts, the five-step flow
npm run smoke             # full flow against the real INE
npm run catalog           # rebuild the catalogue (crawl + download + probe)
```

MIT. Data © Instituto Nacional de Estadística, Uruguay — always cite "Fuente: INE" and the
spreadsheet `source` returns. Maintained by [cambio-uruguay.com](https://cambio-uruguay.com).
