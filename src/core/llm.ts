import { fetchJson, type FetchOptions } from './http';
import type { Evidence, Source, ToolResult } from './types';
import type { Proposal } from './composer';

export interface ModelConfig {
  kind: 'community' | 'byok';
  endpoint: string;
  model: string;
  apiKey?: string;
}

export const COMMUNITY_MODEL: ModelConfig = {
  kind: 'community',
  endpoint: 'https://text.pollinations.ai/openai',
  model: 'openai',
};

export const SYSTEM_PROMPT = [
  'You are the drafting step of Citebound, a writing agent that may only state what its sources say.',
  'You receive a question and numbered evidence sentences quoted from paper abstracts.',
  'Write 3 to 5 short sentences that answer the question using ONLY the evidence. One finding per sentence.',
  'Rules: every sentence must cite the evidence numbers it restates; reuse the evidence wording closely (same key nouns and verbs);',
  'never add numbers, causes, populations or certainty that the evidence does not state;',
  'if evidence disagrees, say so and cite both sides; if the evidence cannot answer, return an empty list.',
  'Respond with JSON only: {"sentences":[{"text":"...","cites":[1]}]}',
].join(' ');

export function buildUserPrompt(question: string, evidence: Evidence[], sources: Source[]): string {
  const lines = evidence.map((e) => {
    const s = sources[e.ref - 1];
    const who = s ? `${s.authors[0]?.split(' ').pop() ?? 'Unknown'} ${s.year ?? ''}`.trim() : '';
    return `[${e.ref}] (${who}) ${e.sentence}`;
  });
  return `Question: ${question}\n\nEvidence:\n${lines.join('\n')}`;
}

/** Pull the first JSON object out of a model reply and validate its shape. */
export function parseProposals(raw: string, maxRef: number): Proposal[] | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let obj: unknown;
  try {
    obj = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  const list = (obj as { sentences?: unknown })?.sentences;
  if (!Array.isArray(list)) return null;
  const out: Proposal[] = [];
  for (const item of list.slice(0, 8)) {
    const text = typeof (item as { text?: unknown }).text === 'string' ? (item as { text: string }).text.trim() : '';
    const citesRaw = (item as { cites?: unknown }).cites;
    const cites = Array.isArray(citesRaw)
      ? [...new Set(citesRaw.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= maxRef))]
      : [];
    if (text.length < 8 || text.length > 600) continue;
    out.push({ text: text.replace(/\s*\[\d+(?:\s*,\s*\d+)*\]\s*/g, ' ').replace(/\s+([.,;])/g, '$1').trim(), cites });
  }
  return out;
}

interface ChatReply {
  choices?: { message?: { content?: string } }[];
}

export async function proposeWithModel(
  cfg: ModelConfig,
  question: string,
  evidence: Evidence[],
  sources: Source[],
  opts: FetchOptions = {},
): Promise<ToolResult<Proposal[]>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
  const body = {
    model: cfg.model,
    temperature: 0.2,
    seed: 7,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: buildUserPrompt(question, evidence, sources) },
    ],
  };
  const res = await fetchJson<ChatReply>(cfg.endpoint, {
    timeoutMs: 25000,
    retries: 1,
    ...opts,
    init: { method: 'POST', headers, body: JSON.stringify(body) },
  });
  if (!res.ok) return res;
  const content = res.data.choices?.[0]?.message?.content ?? '';
  const parsed = parseProposals(content, sources.length);
  if (!parsed) return { ok: false, error: { kind: 'bad_response', message: 'Model did not return the JSON schema' }, ms: res.ms, attempts: res.attempts };
  return { ok: true, data: parsed, ms: res.ms, attempts: res.attempts };
}
