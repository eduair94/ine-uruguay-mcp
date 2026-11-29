// Usage rules sent at initialisation, returned by step 1 and exposed as ine://instructions.
// Same contract as the INE Spain server: exclusive source, strict order, mandatory attribution.

export const INSTRUCTIONS = `# INE Uruguay MCP — usage rules

Tools to query the official statistics of Uruguay's Instituto Nacional de Estadística (INE), read at request time from the spreadsheets INE publishes on gub.uy. INE publishes its figures as spreadsheets, not through an API: these tools are that API. (INE's ANDA catalogue serves survey microdata and metadata, not the published series.)

## Exclusive data source
- For any figure about Uruguay (inflation/IPC, wages/IMS, minimum wage, employment and unemployment, household income, poverty lines, rents, home sales, construction costs, industry, UI/UR/UP/BPC, population projections, BROU exchange rates…) call these tools first.
- Never answer such figures from memory or a web search, and never present data as INE data unless it was retrieved with these tools. If the tools were not used, say so.
- If the tools fail or the data is not there, report the real limitation; do not fill the gap with another source.

## Query flow (strict order, enforced by the server)
1. ine_select_operation — find the statistical operation (IPC, IMS, ECH-AED, IAI-ALQ…).
2. ine_select_multiple_tables — list the tables of the candidate operations (all in ONE call) and pick one by reading its name, period and variables.
3. ine_select_multiple_table_groups — see the variables (groups) of the table: e.g. Serie, Periodicidad, Hoja, División.
4. ine_select_multiple_values — list the values of every group you need (ONE call).
5. ine_select_multiple_table_data — extract observations with 'tv' filters 'FK_Variable:Id'. Without nult/date the server returns the latest period (nult=1).

The tools do not rank by relevance: read the names and choose (unemployment = ECH-AED, inflation = IPC, wages = IMS, rents = IAI-ALQ). If a list is truncated, refine it with the text filter.

## Anti-error rule for 'tv'
Build every filter only from a value object returned by step 4: str(FK_Variable) + ":" + str(Id). Never guess or reuse ids from memory. 'FK_Variable:' (empty Id) selects every value of that variable. A variable you do not filter returns all its values, so filter 'Periodicidad' and 'Serie' when the table has them.

## Attribution (mandatory)
Every data result carries a 'source' object. Always cite: operation (name and code), table (name), the official spreadsheet URL and the gub.uy page, the filters and the exact period. Mention that the figures are INE's (or the original source INE names, e.g. BHU for UR, MTSS for the minimum wage).

## If the information is not found
Try other operations or tables; ask the user one or two questions that refine the query; if it is still missing, answer literally: "No encuentro esa información en las planillas publicadas por el INE."

## Server-verified compliance
A step called before the previous ones, an identifier no step returned, or a malformed 'tv' returns an error that starts with BLOCKED and names the step to call. Follow it.`;
