// A standalone INE Uruguay MCP server. Hosts that already run an MCP server can call
// registerIneTools() on their own instance instead (see README, "Embed in your server").

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { INSTRUCTIONS } from "./instructions.js";
import { registerIneTools, type IneToolsOptions } from "./tools.js";

export const VERSION = "0.1.0";

export function buildServer(opts: IneToolsOptions = {}): McpServer {
  const server = new McpServer({ name: "ine-uruguay", version: VERSION }, { instructions: INSTRUCTIONS });
  registerIneTools(server, opts);
  return server;
}
