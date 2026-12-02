import { describe, expect, it } from 'vitest';
import { fetchJson, retryAfterMs } from '../../src/core/http';
import { fakeFetch, json, noSleep } from './helpers';

describe('fetchJson', () => {
  it('returns data on success', async () => {
    const f = fakeFetch(() => json({ a: 1 }));
    const r = await fetchJson('https://x.test', { fetchImpl: f, sleep: noSleep });
    expect(r).toMatchObject({ ok: true, data: { a: 1 }, attempts: 1 });
  });

  it('retries 429 and honours Retry-After', async () => {
    let n = 0;
    const waits: number[] = [];
    const f = fakeFetch(() => (++n < 3 ? json({}, 429, { 'Retry-After': '2' }) : json({ ok: true })));
    const r = await fetchJson('https://x.test', { fetchImpl: f, retries: 2, sleep: async (ms) => void waits.push(ms) });
    expect(r.ok).toBe(true);
    expect(r.attempts).toBe(3);
    expect(waits).toEqual([2000, 2000]);
  });

  it('reports rate limiting after the last retry', async () => {
    const f = fakeFetch(() => json({}, 429));
    const r = await fetchJson('https://x.test', { fetchImpl: f, retries: 1, sleep: noSleep });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.kind).toBe('rate_limited');
    expect(f.calls).toHaveLength(2);
  });

  it('does not retry a 404', async () => {
    const f = fakeFetch(() => json({}, 404));
    const r = await fetchJson('https://x.test', { fetchImpl: f, retries: 3, sleep: noSleep });
    expect(f.calls).toHaveLength(1);
    if (!r.ok) expect(r.error).toMatchObject({ kind: 'http', status: 404 });
  });

  it('times out a hung request', async () => {
    const f = fakeFetch((_u, init) => new Promise<Response>((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new DOMException('Aborted', 'AbortError')))));
    const r = await fetchJson('https://x.test', { fetchImpl: f, retries: 0, timeoutMs: 20, sleep: noSleep });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.kind).toBe('timeout');
  });

  it('flags invalid JSON', async () => {
    const f = fakeFetch(() => new Response('<html>', { status: 200 }));
    const r = await fetchJson('https://x.test', { fetchImpl: f, sleep: noSleep });
    if (!r.ok) expect(r.error.kind).toBe('bad_response');
    expect(r.ok).toBe(false);
  });

  it('stops when the caller cancels', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    const f = fakeFetch(() => json({}));
    const r = await fetchJson('https://x.test', { fetchImpl: f, signal: ctrl.signal, sleep: noSleep });
    if (!r.ok) expect(r.error.kind).toBe('aborted');
    expect(f.calls).toHaveLength(0);
  });

  it('maps network errors', async () => {
    const f = fakeFetch(() => {
      throw new TypeError('Failed to fetch');
    });
    const r = await fetchJson('https://x.test', { fetchImpl: f, retries: 1, sleep: noSleep });
    if (!r.ok) expect(r.error).toMatchObject({ kind: 'network', message: 'Failed to fetch' });
    expect(f.calls).toHaveLength(2);
  });
});

describe('retryAfterMs', () => {
  it('parses seconds, dates and caps hostile values', () => {
    expect(retryAfterMs('3')).toBe(3000);
    expect(retryAfterMs('99999')).toBe(8000);
    expect(retryAfterMs(new Date(Date.now() + 1500).toUTCString())).toBeGreaterThan(0);
    expect(retryAfterMs('soon')).toBeNull();
    expect(retryAfterMs(null)).toBeNull();
  });
});
