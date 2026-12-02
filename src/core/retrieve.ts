import { fetchJson, type FetchOptions } from './http';
import type { Source, SourceOrigin, ToolResult } from './types';
import { openAlexUrl, parseOpenAlex } from '../tools/openalex';
import { crossrefUrl, parseCrossref } from '../tools/crossref';
import { europePmcUrl, parseEuropePmc } from '../tools/europepmc';

export interface SearchTool {
  id: SourceOrigin;
  label: string;
  url: (q: string) => string;
  parse: (json: unknown) => Source[];
}

export const TOOLS: Record<SourceOrigin, SearchTool> = {
  openalex: { id: 'openalex', label: 'OpenAlex', url: (q) => openAlexUrl(q), parse: parseOpenAlex },
  crossref: { id: 'crossref', label: 'Crossref', url: (q) => crossrefUrl(q), parse: parseCrossref },
  europepmc: { id: 'europepmc', label: 'Europe PMC (PubMed)', url: (q) => europePmcUrl(q), parse: parseEuropePmc },
};

/** Tiny TTL cache so re-running a question never re-spends a source's rate limit. */
export class ResponseCache {
  private readonly mem = new Map<string, { at: number; data: unknown }>();
  constructor(private readonly ttlMs = 60 * 60 * 1000, private readonly store: Storage | null = null) {}
  get(key: string): unknown {
    const hit = this.mem.get(key);
    if (hit && Date.now() - hit.at < this.ttlMs) return hit.data;
    if (this.store) {
      try {
        const raw = this.store.getItem(`cb:${key}`);
        if (raw) {
          const parsed = JSON.parse(raw) as { at: number; data: unknown };
          if (Date.now() - parsed.at < this.ttlMs) {
            this.mem.set(key, parsed);
            return parsed.data;
          }
        }
      } catch {
        /* storage unavailable or corrupt: treat as a miss */
      }
    }
    return undefined;
  }
  set(key: string, data: unknown): void {
    const entry = { at: Date.now(), data };
    this.mem.set(key, entry);
    if (this.store) {
      try {
        this.store.setItem(`cb:${key}`, JSON.stringify(entry));
      } catch {
        /* quota exceeded: memory cache still works */
      }
    }
  }
}

export async function runSearch(tool: SearchTool, query: string, opts: FetchOptions & { cache?: ResponseCache } = {}): Promise<ToolResult<Source[]>> {
  const url = tool.url(query);
  const cached = opts.cache?.get(url);
  if (cached !== undefined) {
    try {
      return { ok: true, data: tool.parse(cached), ms: 0, attempts: 0 };
    } catch {
      /* fall through to network */
    }
  }
  const res = await fetchJson(url, opts);
  if (!res.ok) return res;
  try {
    const data = tool.parse(res.data);
    opts.cache?.set(url, res.data);
    return { ok: true, data, ms: res.ms, attempts: res.attempts };
  } catch (err) {
    return { ok: false, error: { kind: 'bad_response', message: err instanceof Error ? err.message : 'Unexpected shape' }, ms: res.ms, attempts: res.attempts };
  }
}

function titleKey(t: string): string {
  return t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 90);
}

/** Merge the same work found by several tools: keep the longest abstract, union where it was seen. */
export function dedupe(lists: Source[][]): Source[] {
  const byKey = new Map<string, Source>();
  const byTitle = new Map<string, string>();
  for (const list of lists) {
    for (const s of list) {
      const tk = titleKey(s.title);
      const existingKey = byKey.has(s.key) ? s.key : byTitle.get(tk);
      const prev = existingKey ? byKey.get(existingKey) : undefined;
      if (!prev) {
        byKey.set(s.key, { ...s, seenIn: [...s.seenIn] });
        byTitle.set(tk, s.key);
        continue;
      }
      const merged: Source = {
        ...prev,
        abstract: s.abstract.length > prev.abstract.length ? s.abstract : prev.abstract,
        authors: prev.authors.length ? prev.authors : s.authors,
        venue: prev.venue || s.venue,
        year: prev.year ?? s.year,
        doi: prev.doi ?? s.doi,
        citedBy: Math.max(prev.citedBy, s.citedBy),
        seenIn: [...new Set([...prev.seenIn, ...s.seenIn])],
      };
      byKey.set(prev.key, merged);
    }
  }
  return [...byKey.values()];
}
