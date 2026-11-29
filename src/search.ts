// Tolerant literal filtering, like the INE Spain server: no relevance model, no embeddings.
// A term matches when it is contained in the name (or the description), ignoring case and
// accents. The model reads the short list and chooses; when a list is truncated it refines.

import { fold } from "./sheet/period.js";

export interface Match<T> {
  item: T;
  matched_terms: string[];
  matched_in_name: string[];
  matched_only_in_description: string[];
}

export interface SearchResult<T> {
  total_catalog: number;
  matches: number;
  filter_mode: "all" | "any_term";
  truncated: boolean;
  items: Match<T>[];
}

export function search<T>(
  items: T[],
  queries: string[] | undefined,
  name: (t: T) => string,
  description: (t: T) => string = () => "",
  limit = 100,
): SearchResult<T> {
  const terms = [...new Set((queries ?? []).map((q) => fold(q)).filter((q) => q.length >= 2))];
  if (!terms.length) {
    return {
      total_catalog: items.length,
      matches: items.length,
      filter_mode: "all",
      truncated: items.length > limit,
      items: items.slice(0, limit).map((item) => ({ item, matched_terms: [], matched_in_name: [], matched_only_in_description: [] })),
    };
  }
  const found: Match<T>[] = [];
  for (const item of items) {
    const n = fold(name(item));
    const d = fold(description(item));
    const inName = terms.filter((t) => n.includes(t));
    const inDesc = terms.filter((t) => !inName.includes(t) && d.includes(t));
    if (inName.length || inDesc.length) {
      found.push({ item, matched_terms: [...inName, ...inDesc], matched_in_name: inName, matched_only_in_description: inDesc });
    }
  }
  // Stable: more matched terms first, catalogue order otherwise. Still the model's call.
  found.sort((a, b) => b.matched_terms.length - a.matched_terms.length);
  return { total_catalog: items.length, matches: found.length, filter_mode: "any_term", truncated: found.length > limit, items: found.slice(0, limit) };
}
