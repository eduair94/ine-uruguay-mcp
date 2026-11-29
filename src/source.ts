// Where tables come from at request time: the official INE spreadsheet, downloaded and read on
// demand, then kept for a few hours. Every figure the tools return was read from INE's own file
// during the session's TTL window, never from a copy maintained by this project.

import type { CatalogTable } from "./catalog.js";
import { parseBuffer, type ParsedTable } from "./sheet/parse.js";

export interface TableSource {
  get(table: CatalogTable): Promise<ParsedTable>;
}

export interface HttpSourceOptions {
  /** How long a read spreadsheet is reused, in ms. Default 6 h (INE updates monthly). */
  ttlMs?: number;
  timeoutMs?: number;
  maxBytes?: number;
  maxEntries?: number;
  userAgent?: string;
  fetch?: typeof fetch;
}

export const DEFAULT_USER_AGENT = "ine-uruguay-mcp (+https://github.com/eduair94/ine-uruguay-mcp)";

export function httpTableSource(opts: HttpSourceOptions = {}): TableSource {
  const ttl = opts.ttlMs ?? 6 * 3600_000;
  const timeout = opts.timeoutMs ?? 60_000;
  const maxBytes = opts.maxBytes ?? 40 * 1024 * 1024;
  const maxEntries = opts.maxEntries ?? 80;
  const doFetch = opts.fetch ?? fetch;
  const cache = new Map<string, { at: number; table: ParsedTable }>();
  const inflight = new Map<string, Promise<ParsedTable>>();

  async function load(t: CatalogTable): Promise<ParsedTable> {
    const res = await doFetch(t.Url, { headers: { "user-agent": opts.userAgent ?? DEFAULT_USER_AGENT }, signal: AbortSignal.timeout(timeout) });
    if (!res.ok) throw new Error(`INE answered HTTP ${res.status} for ${t.Archivo}`);
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > maxBytes) throw new Error(`${t.Archivo} is larger than ${maxBytes} bytes`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new Error(`${t.Archivo} is larger than ${maxBytes} bytes`);
    const parsed = parseBuffer(buf);
    if (!parsed.series.length) throw new Error(`${t.Archivo} no longer contains a readable time series (INE may have changed its layout)`);
    return parsed;
  }

  return {
    async get(t) {
      const hit = cache.get(t.Url);
      if (hit && Date.now() - hit.at < ttl) {
        cache.delete(t.Url);
        cache.set(t.Url, hit);
        return hit.table;
      }
      const pending = inflight.get(t.Url);
      if (pending) return pending;
      const p = load(t)
        .then((table) => {
          cache.set(t.Url, { at: Date.now(), table });
          while (cache.size > maxEntries) cache.delete(cache.keys().next().value!);
          return table;
        })
        .catch((err) => {
          // A stale copy beats no answer when INE is briefly down; it is labelled by its date.
          if (hit) return hit.table;
          throw err;
        })
        .finally(() => inflight.delete(t.Url));
      inflight.set(t.Url, p);
      return p;
    },
  };
}
