import { readFileSync } from 'node:fs';

export const fixture = (name: string): unknown => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;

/** A fetch double that records calls and answers from a handler. */
export function fakeFetch(handler: Handler): typeof fetch & { calls: { url: string; init?: RequestInit }[] } {
  const calls: { url: string; init?: RequestInit }[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    return handler(url, init);
  }) as typeof fetch & { calls: typeof calls };
  f.calls = calls;
  return f;
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

/** Route the three search APIs (and the model) to recorded fixtures. */
export function fixtureFetch(set: 'sleep' | 'purple', model?: string, overrides: Partial<Record<'openalex' | 'crossref' | 'europepmc' | 'model', Handler>> = {}) {
  return fakeFetch((url, init) => {
    if (url.includes('api.openalex.org')) return overrides.openalex?.(url, init) ?? json(fixture(`openalex-${set}.json`));
    if (url.includes('api.crossref.org')) return overrides.crossref?.(url, init) ?? json(fixture(`crossref-${set}.json`));
    if (url.includes('europepmc')) return overrides.europepmc?.(url, init) ?? (set === 'sleep' ? json(fixture('epmc-sleep.json')) : json({ resultList: { result: [] } }));
    if (overrides.model) return overrides.model(url, init);
    if (model) return json(fixture(model));
    return json({ error: 'no model' }, 500);
  });
}

export const noSleep = async (): Promise<void> => undefined;
