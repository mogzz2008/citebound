import { describe, expect, it } from 'vitest';
import { buildUserPrompt, COMMUNITY_MODEL, parseProposals, proposeWithModel, SYSTEM_PROMPT } from '../../src/core/llm';
import type { Evidence, Source } from '../../src/core/types';
import { fakeFetch, fixture, json, noSleep } from './helpers';

const src: Source = { key: 'a', origin: 'openalex', seenIn: ['openalex'], title: 'T', authors: ['Ada Lovelace'], year: 2020, venue: '', doi: null, url: 'https://x', abstract: '', citedBy: 0 };
const ev: Evidence[] = [{ ref: 1, sourceKey: 'a', sentence: 'Sleep loss impaired memory.', score: 1 }];

describe('parseProposals', () => {
  it('reads JSON inside code fences and strips inline [n] markers', () => {
    const p = parseProposals('```json\n{"sentences":[{"text":"Sleep loss impaired memory [1].","cites":[1]}]}\n```', 3);
    expect(p).toEqual([{ text: 'Sleep loss impaired memory.', cites: [1] }]);
  });
  it('drops out-of-range or junk citations and tiny sentences', () => {
    const p = parseProposals('{"sentences":[{"text":"A real sentence here.","cites":[0,2,9,"x",2]},{"text":"ok","cites":[1]}]}', 3);
    expect(p).toEqual([{ text: 'A real sentence here.', cites: [2] }]);
  });
  it('returns null for non-JSON or the wrong schema', () => {
    expect(parseProposals('I cannot help with that', 3)).toBeNull();
    expect(parseProposals('{"answer": "x"}', 3)).toBeNull();
    expect(parseProposals('{broken', 3)).toBeNull();
  });
});

describe('proposeWithModel', () => {
  it('sends the evidence-only prompt and parses a real recorded reply', async () => {
    const f = fakeFetch(() => json(fixture('model-sleep.json')));
    const r = await proposeWithModel(COMMUNITY_MODEL, 'Q?', ev, Array(8).fill(src), { fetchImpl: f, sleep: noSleep });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data).toHaveLength(4);
    const body = JSON.parse(String(f.calls[0].init?.body));
    expect(body.messages[0].content).toBe(SYSTEM_PROMPT);
    expect(body.messages[1].content).toContain('[1] (Lovelace 2020) Sleep loss impaired memory.');
    expect((f.calls[0].init?.headers as Record<string, string>).Authorization).toBeUndefined();
  });
  it('adds a bearer token for your own key', async () => {
    const f = fakeFetch(() => json({ choices: [{ message: { content: '{"sentences":[]}' } }] }));
    await proposeWithModel({ kind: 'byok', endpoint: 'https://llm.test/v1/chat/completions', model: 'm', apiKey: 'sk-test' }, 'Q', ev, [src], { fetchImpl: f, sleep: noSleep });
    expect((f.calls[0].init?.headers as Record<string, string>).Authorization).toBe('Bearer sk-test');
  });
  it('reports a schema violation as bad_response', async () => {
    const f = fakeFetch(() => json({ choices: [{ message: { content: 'Sure! Here is a summary.' } }] }));
    const r = await proposeWithModel(COMMUNITY_MODEL, 'Q', ev, [src], { fetchImpl: f, sleep: noSleep });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.kind).toBe('bad_response');
  });
  it('builds a prompt that names every evidence line', () => {
    expect(buildUserPrompt('Q?', ev, [src])).toBe('Question: Q?\n\nEvidence:\n[1] (Lovelace 2020) Sleep loss impaired memory.');
  });
});
