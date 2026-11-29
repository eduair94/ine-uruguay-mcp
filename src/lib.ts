// Library entry: embed the five INE Uruguay tools in your own MCP server, or build one.
export { buildServer, VERSION } from "./server.js";
export { registerIneTools, defaultSessionKey, selectSeries, INE_TOOLS, type IneToolsOptions, type RequestExtra } from "./tools.js";
export { INSTRUCTIONS } from "./instructions.js";
export { loadCatalog, type Catalog, type CatalogOperation, type CatalogTable } from "./catalog.js";
export { httpTableSource, type TableSource, type HttpSourceOptions } from "./source.js";
export { SessionStore, FlowState, OperationsCatalog } from "./state.js";
export { parseBuffer, parseWorkbook, type ParsedTable, type Group, type Value, type Series, type Observation } from "./sheet/parse.js";
