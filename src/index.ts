#!/usr/bin/env node
// CLI entry. MCP_TRANSPORT=stdio (default) for local clients, or http for a Streamable-HTTP
// endpoint on MCP_PORT (default 8790), path /mcp. The HTTP mode is stateful: the SDK assigns an
// mcp-session-id at initialisation, which is what keeps the five-step order per client.

import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { buildServer, VERSION } from "./server.js";

const TRANSPORT = (process.env.MCP_TRANSPORT || "stdio").trim().toLowerCase();
const PORT = Number(process.env.MCP_PORT || 8790);
const HOST = process.env.MCP_HOST || "127.0.0.1";
const MAX_SESSIONS = 500;

async function runStdio() {
  await buildServer().connect(new StdioServerTransport());
  console.error(`ine-uruguay-mcp ${VERSION} on stdio`);
}

async function runHttp() {
  const transports = new Map<string, StreamableHTTPServerTransport>();
  const http = createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://localhost");
    if (url.pathname === "/health") {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ status: "ok", version: VERSION, sessions: transports.size }));
      return;
    }
    if (url.pathname !== "/mcp") {
      res.writeHead(404).end("Not found");
      return;
    }
    try {
      const body = req.method === "POST" ? await readBody(req) : undefined;
      const sid = req.headers["mcp-session-id"];
      let transport = typeof sid === "string" ? transports.get(sid) : undefined;
      if (!transport) {
        if (req.method !== "POST" || !isInitializeRequest(body)) {
          res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: "Bad request: no valid session; send initialize first." }, id: null }));
          return;
        }
        transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (id) => {
            transports.set(id, transport!);
            while (transports.size > MAX_SESSIONS) {
              const oldest = transports.keys().next().value!;
              transports.get(oldest)?.close();
              transports.delete(oldest);
            }
          },
        });
        transport.onclose = () => {
          if (transport!.sessionId) transports.delete(transport!.sessionId);
        };
        await buildServer().connect(transport);
      }
      await transport.handleRequest(req, res, body);
    } catch (err) {
      console.error("request error:", err instanceof Error ? err.message : err);
      if (!res.headersSent) res.writeHead(500).end("Internal error");
    }
  });
  http.listen(PORT, HOST, () => console.error(`ine-uruguay-mcp ${VERSION} on http://${HOST}:${PORT}/mcp`));
}

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : undefined);
      } catch {
        resolve(undefined);
      }
    });
    req.on("error", () => resolve(undefined));
  });
}

if (TRANSPORT !== "stdio" && TRANSPORT !== "http") {
  console.error(`MCP_TRANSPORT='${TRANSPORT}' is not valid: use 'stdio' or 'http'.`);
  process.exit(1);
}
(TRANSPORT === "http" ? runHttp() : runStdio()).catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
