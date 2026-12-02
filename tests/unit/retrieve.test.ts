import { describe, expect, it } from 'vitest';
import { dedupe, ResponseCache, runSearch, TOOLS } from '../../src/core/retrieve';
import type { Source } from '../../src/core/types';
import { fakeFetch, fixture, json, noSleep } from './helpers';

const src = (o: Partial<Source>): Source => ({
  key: 'k', origin: 'openalex', seenIn: ['openalex'], title: 'T', authors: [], year: 2020, venue: '', doi: null, url: 'https://x', abstract: '', citedBy: 0, ...o,
});

describe('dedupe', () => {
  it('merges by DOI and by title, keeps the longest abstract and the union of tools', () => {
    const a = src({ key: '10.1/a', doi: '10.1/a', title: 'Sleep and memory', abstract: 'short', citedBy: 3 });
    const b = src({ key: '10.1/a', origin: 'crossref', seenIn: ['crossref'], title: 'Sleep and Memory', abstract: 'a much longer abstract', citedBy: 9 });
    const c = src({ key: 'pmid:1', origin: 'europepmc', seenIn: ['europepmc'], title: 'Sleep and memory.', abstract: 'x' });
    const out = dedupe([[a], [b], [c]]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ abstract: 'a much longer abstract', citedBy: 9 });
    expect(out[0].seenIn.sort()).toEqual(['crossref', 'europepmc', 'openalex']);
  });
});

describe('runSearch', () => {
  it('serves repeats from the cache', async () => {
    const f = fakeFetch(() => json(fixture('openalex-sleep.json')));
    const cache = new ResponseCache();
    const one = await runSearch(TOOLS.openalex, 'sleep', { fetchImpl: f, cache, sleep: noSleep });
    const two = await runSearch(TOOLS.openalex, 'sleep', { fetchImpl: f, cache, sleep: noSleep });
    expect(one.ok && two.ok).toBe(true);
    expect(two.attempts).toBe(0);
    expect(f.calls).toHaveLength(1);
  });
  it('turns an unexpected payload into bad_response', async () => {
    const f = fakeFetch(() => json({ hello: 'world' }));
    const r = await runSearch(TOOLS.crossref, 'sleep', { fetchImpl: f, sleep: noSleep });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.kind).toBe('bad_response');
  });
  it('persists to storage and survives corrupt entries', () => {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) } as unknown as Storage;
    const c1 = new ResponseCache(1000, store);
    c1.set('u', { a: 1 });
    expect(new ResponseCache(1000, store).get('u')).toEqual({ a: 1 });
    mem.set('cb:bad', '{oops');
    expect(new ResponseCache(1000, store).get('bad')).toBeUndefined();
  });
});
