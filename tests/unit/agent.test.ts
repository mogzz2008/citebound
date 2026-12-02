import { describe, expect, it } from 'vitest';
import { findGaps, runAgent } from '../../src/core/agent';
import { COMMUNITY_MODEL } from '../../src/core/llm';
import type { TraceEvent } from '../../src/core/types';
import { fixtureFetch, json, noSleep } from './helpers';

const Q = 'Does sleep deprivation impair working memory?';

describe('runAgent: ask', () => {
  it('answers from evidence without a model, every sentence supported and cited', async () => {
    const trace: TraceEvent[] = [];
    const r = await runAgent({ mode: 'ask', input: Q, model: null, fetchImpl: fixtureFetch('sleep'), sleep: noSleep, onTrace: (e) => trace.push(e) });
    expect(r.outcome).toBe('answered');
    expect(r.composer).toBe('extractive');
    expect(r.sources.length).toBe(8);
    expect(r.sentences.length).toBeGreaterThanOrEqual(3);
    expect(r.sentences.every((s) => s.check.verdict === 'supported' && s.cites.length > 0)).toBe(true);
    expect(r.sources.some((s) => s.seenIn.length > 1)).toBe(true);
    expect(trace.map((t) => t.step)).toEqual(expect.arrayContaining(['plan', 'retrieve', 'rank', 'evidence', 'compose', 'check', 'conflicts', 'done']));
    expect(r.toolStatus.europepmc?.ok).toBe(true);
  });

  it('checks a real model draft and keeps the sentences that hold', async () => {
    const r = await runAgent({ mode: 'ask', input: Q, model: COMMUNITY_MODEL, fetchImpl: fixtureFetch('sleep', 'model-sleep.json'), sleep: noSleep });
    expect(r.composer).toBe('model');
    expect(r.sentences).toHaveLength(4);
    expect(r.sentences.filter((s) => s.check.verdict === 'supported').length).toBeGreaterThanOrEqual(3);
  });

  it('turns model overreach into questions', async () => {
    const r = await runAgent({ mode: 'ask', input: Q, model: COMMUNITY_MODEL, fetchImpl: fixtureFetch('sleep', 'model-overreach.json'), sleep: noSleep });
    const [good, wrongNumber, coffee] = r.sentences;
    expect(good.check.verdict).toBe('supported');
    expect(wrongNumber.check.verdict).not.toBe('supported');
    expect(wrongNumber.question).toMatch(/^Is there a source showing that sleep deprivation improves/);
    expect(wrongNumber.cites).toEqual([]);
    expect(coffee.check.verdict).not.toBe('supported');
    expect(r.outcome).toBe('answered');
  });

  it('falls back to extractive when the model fails', async () => {
    const trace: TraceEvent[] = [];
    const r = await runAgent({ mode: 'ask', input: Q, model: COMMUNITY_MODEL, fetchImpl: fixtureFetch('sleep', undefined, { model: () => json({}, 503) }), sleep: noSleep, onTrace: (e) => trace.push(e) });
    expect(r.composer).toBe('extractive');
    expect(trace.some((t) => t.step === 'compose' && t.status === 'warn')).toBe(true);
    expect(r.sentences.length).toBeGreaterThan(0);
  });

  it('degrades gracefully when one source is rate-limited', async () => {
    const r = await runAgent({ mode: 'ask', input: Q, model: null, fetchImpl: fixtureFetch('sleep', undefined, { crossref: () => json({}, 429) }), sleep: noSleep });
    expect(r.outcome).toBe('partial');
    expect(r.toolStatus.crossref).toMatchObject({ ok: false, error: { kind: 'rate_limited' } });
    expect(r.sentences.length).toBeGreaterThan(0);
  });

  it('refuses to write when every source fails', async () => {
    const r = await runAgent({ mode: 'ask', input: Q, model: null, fetchImpl: fixtureFetch('sleep', undefined, { openalex: () => json({}, 500), crossref: () => json({}, 500), europepmc: () => json({}, 500) }), sleep: noSleep });
    expect(r.outcome).toBe('failed');
    expect(r.sentences).toEqual([]);
    expect(r.refusal).toMatch(/will not write without sources/);
  });

  it('refuses when nothing retrieved addresses the question', async () => {
    const r = await runAgent({ mode: 'ask', input: 'Do purple keyboards make programmers type faster?', model: COMMUNITY_MODEL, fetchImpl: fixtureFetch('purple', 'model-sleep.json'), sleep: noSleep });
    expect(r.outcome).toBe('refused');
    expect(r.sentences).toEqual([]);
    expect(r.refusal).toMatch(/won't write an answer I can't cite/);
    expect(r.composer).toBe('none');
  });

  it('refuses an empty question without calling any tool', async () => {
    const f = fixtureFetch('sleep');
    const r = await runAgent({ mode: 'ask', input: 'what is it?', model: null, fetchImpl: f, sleep: noSleep });
    expect(r.outcome).toBe('refused');
    expect(f.calls).toHaveLength(0);
  });

  it('stops when cancelled', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    const r = await runAgent({ mode: 'ask', input: Q, model: null, signal: ctrl.signal, fetchImpl: fixtureFetch('sleep'), sleep: noSleep });
    expect(r.outcome).toBe('failed');
  });
});

describe('runAgent: check', () => {
  it('grades each pasted sentence and questions the unsupported ones', async () => {
    const draft = 'Sleep deprivation impairs working memory. Sleep deprivation improves working memory in all adults by 40%. Coffee fully reverses the deficit within an hour.';
    const r = await runAgent({ mode: 'check', input: draft, model: COMMUNITY_MODEL, fetchImpl: fixtureFetch('sleep', 'model-overreach.json'), sleep: noSleep });
    expect(r.composer).toBe('none');
    expect(r.sentences.map((s) => s.check.verdict)).toEqual(['supported', 'contradicted', 'unsupported']);
    expect(r.sentences.map((s) => s.author)).toEqual(['user', 'user', 'user']);
    expect(r.sentences[1].check.reasons.join(' ')).toMatch(/40% not in the source/);
    expect(r.sentences[2].question).toBe('Is there a source showing that coffee fully reverses the deficit within an hour?');
  });
});

describe('findGaps', () => {
  it('lists question terms no evidence mentions', () => {
    expect(findGaps(['sleep', 'unicorns'], [{ ref: 1, sourceKey: 'a', sentence: 'Sleep matters for memory.', score: 1 }])).toEqual(['unicorns']);
  });
});
