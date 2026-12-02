import { checkClaim } from './checker';
import { composeExtractive, type Proposal } from './composer';
import { findConflicts } from './conflicts';
import { passages, selectEvidence, termCoverage } from './evidence';
import type { FetchOptions } from './http';
import { proposeWithModel, type ModelConfig } from './llm';
import { plan as makePlan } from './planner';
import { dedupe, runSearch, TOOLS, type ResponseCache } from './retrieve';
import type { DraftSentence, Evidence, RunResult, Source, SourceOrigin, StepId, ToolResult, TraceEvent } from './types';
import { contentStems, sentences as splitSentences, stem, toQuestion, unique, words } from './text';

export interface RunOptions {
  mode: 'ask' | 'check';
  /** Question for "ask"; the pasted paragraph for "check". */
  input: string;
  model: ModelConfig | null;
  signal?: AbortSignal;
  cache?: ResponseCache;
  onTrace?: (e: TraceEvent) => void;
  fetchImpl?: typeof fetch;
  sleep?: FetchOptions['sleep'];
  maxSources?: number;
}

const TOOL_TIMEOUT = 12000;

/**
 * The Citebound loop: plan → retrieve (parallel tools) → rank → evidence → compose → check → conflicts.
 * The composer proposes; the checker decides. Nothing reaches the draft without a matching source sentence.
 */
export async function runAgent(o: RunOptions): Promise<RunResult> {
  const t0 = Date.now();
  const trace = (step: StepId, status: TraceEvent['status'], label: string, detail?: string): void =>
    o.onTrace?.({ step, status, label, detail, at: Date.now() - t0 });
  const fetchOpts: FetchOptions = { signal: o.signal, fetchImpl: o.fetchImpl, sleep: o.sleep, timeoutMs: TOOL_TIMEOUT };

  // 1. plan
  trace('plan', 'start', 'Planning the search');
  const p = makePlan(o.input);
  const toolStatus: RunResult['toolStatus'] = { openalex: null, crossref: null, europepmc: null };
  const empty = (outcome: RunResult['outcome'], refusal: string): RunResult => ({
    plan: p, outcome, sources: [], evidence: [], sentences: [], conflicts: [], gaps: [], toolStatus,
    composer: 'none', refusal, ms: Date.now() - t0,
  });
  if (p.terms.length === 0) {
    trace('plan', 'fail', 'Nothing searchable in the input');
    return empty('refused', 'There is nothing specific enough to search for. Add the topic, population or outcome you mean.');
  }
  trace('plan', 'ok', `Search “${p.query}”`, `${p.tools.map((t) => TOOLS[t].label).join(' + ')}${p.biomedical ? ' · biomedical' : ''}`);

  // 2. retrieve (parallel, each tool fails independently)
  trace('retrieve', 'start', `Calling ${p.tools.length} search tools`);
  const results = await Promise.all(
    p.tools.map(async (id): Promise<[SourceOrigin, ToolResult<Source[]>]> => [id, await runSearch(TOOLS[id], p.query, { ...fetchOpts, cache: o.cache })]),
  );
  const lists: Source[][] = [];
  const failures: string[] = [];
  for (const [id, r] of results) {
    toolStatus[id] = r.ok ? { ok: true, data: r.data.length, ms: r.ms, attempts: r.attempts } : r;
    if (r.ok) lists.push(r.data);
    else failures.push(`${TOOLS[id].label}: ${r.error.kind.replace('_', ' ')}`);
  }
  if (o.signal?.aborted) return empty('failed', 'Cancelled.');
  if (!lists.length) {
    trace('retrieve', 'fail', 'Every search tool failed', failures.join(' · '));
    return empty('failed', `No source could be reached (${failures.join('; ')}). Citebound will not write without sources. Try again in a minute.`);
  }
  const merged = dedupe(lists).filter((s) => s.abstract.length > 80);
  trace('retrieve', failures.length ? 'warn' : 'ok', `${merged.length} works with abstracts`, failures.length ? `Degraded: ${failures.join(' · ')}` : results.map(([id, r]) => `${TOOLS[id].label} ${r.ok ? r.data.length : 0}`).join(' · '));

  // 3. rank works by their best sentence, keep the top N, number them for the reader
  trace('rank', 'start', 'Ranking sources');
  const prelim = passages(merged);
  const prelimEv = selectEvidence(p.question, prelim, { perSource: 1, max: 999 });
  const bestByKey = new Map<string, number>();
  for (const e of prelimEv) bestByKey.set(e.sourceKey, Math.max(bestByKey.get(e.sourceKey) ?? 0, e.score));
  const ranked = [...merged].sort((a, b) => (bestByKey.get(b.key) ?? 0) - (bestByKey.get(a.key) ?? 0) || b.citedBy - a.citedBy);
  const sources = ranked.slice(0, o.maxSources ?? 8);
  const relevant = sources.filter((s) => bestByKey.has(s.key)).length;
  trace('rank', relevant ? 'ok' : 'warn', `${relevant} of ${sources.length} sources speak to the question`);

  // 4. evidence
  trace('evidence', 'start', 'Extracting evidence sentences');
  const pool = passages(sources);
  const evidence = selectEvidence(p.question, pool, { perSource: 2, max: 10 });
  trace('evidence', evidence.length ? 'ok' : 'warn', `${evidence.length} evidence sentences`);

  const gaps = findGaps(p.terms, evidence);
  if (o.mode === 'ask' && !evidence.length) {
    trace('done', 'warn', 'Refused: nothing to ground an answer');
    return {
      plan: p, outcome: 'refused', sources, evidence, sentences: [], conflicts: [], gaps, toolStatus, composer: 'none',
      refusal: `I searched ${p.tools.map((t) => TOOLS[t].label).join(', ')} and found ${merged.length} works, but no abstract sentence addresses “${p.question}”. I won't write an answer I can't cite.`,
      ms: Date.now() - t0,
    };
  }

  // 5. compose (ask) or split (check)
  let proposals: Proposal[] = [];
  let composer: RunResult['composer'] = 'none';
  let author: DraftSentence['author'] = 'user';
  if (o.mode === 'check') {
    proposals = splitSentences(o.input).map((text) => ({ text, cites: [] }));
    trace('compose', 'ok', `Checking your ${proposals.length} sentences`);
  } else {
    trace('compose', 'start', o.model ? 'Model drafting from evidence only' : 'Quoting the strongest evidence');
    if (o.model) {
      const r = await proposeWithModel(o.model, p.question, evidence, sources, { signal: o.signal, fetchImpl: o.fetchImpl, sleep: o.sleep });
      if (r.ok && r.data.length) {
        proposals = r.data;
        composer = 'model';
        author = 'model';
        trace('compose', 'ok', `Model proposed ${proposals.length} sentences`, `${(r.ms / 1000).toFixed(1)} s`);
      } else {
        trace('compose', 'warn', 'Model unavailable, falling back to extractive', r.ok ? 'Empty draft' : r.error.message);
      }
    }
    if (!proposals.length) {
      proposals = composeExtractive(evidence);
      composer = 'extractive';
      author = 'extractive';
      if (!o.model) trace('compose', 'ok', `Quoted ${proposals.length} evidence sentences`);
    }
  }

  // 6. check every sentence against the retrieved text
  trace('check', 'start', 'Checking every sentence against its source');
  const drafted: DraftSentence[] = proposals.map((prop) => checkProposal(prop, pool, author));
  const counts = { supported: 0, weak: 0, contradicted: 0, unsupported: 0 };
  for (const d of drafted) counts[d.check.verdict]++;
  const refused = drafted.length - counts.supported - counts.weak;
  trace('check', refused ? 'warn' : 'ok', `${counts.supported} supported · ${counts.weak} partial · ${refused} turned into questions`);

  // 7. conflicts
  trace('conflicts', 'start', 'Looking for sources that disagree');
  const conflicts = findConflicts(evidence);
  trace('conflicts', conflicts.length ? 'warn' : 'ok', conflicts.length ? `${conflicts.length} disagreement${conflicts.length > 1 ? 's' : ''} found` : 'No disagreements');

  const grounded = counts.supported + counts.weak;
  const outcome: RunResult['outcome'] = grounded === 0 && o.mode === 'ask' ? 'refused' : failures.length ? 'partial' : 'answered';
  trace('done', outcome === 'refused' ? 'warn' : 'ok', outcome === 'refused' ? 'Refused: no sentence survived the check' : `Done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return {
    plan: p, outcome, sources, evidence, sentences: drafted, conflicts, gaps, toolStatus, composer,
    refusal: outcome === 'refused' ? 'Every drafted sentence failed the citation check, so nothing is stated. The open questions below are what the sources could not answer.' : null,
    ms: Date.now() - t0,
  };
}

/** Check a proposal clause by clause; cites follow the evidence, not the model's claim about it. */
export function checkProposal(prop: Proposal, pool: ReturnType<typeof passages>, author: DraftSentence['author']): DraftSentence {
  const check = checkClaim(prop.text, pool, prop.cites.length ? prop.cites : undefined);
  const grounded = check.verdict === 'supported' || check.verdict === 'weak';
  return { text: prop.text, cites: grounded ? check.cites : [], check, question: check.verdict === 'supported' ? null : toQuestion(prop.text), author };
}

/** Question terms that no evidence sentence mentions: shown as explicit gaps. */
export function findGaps(terms: string[], evidence: Evidence[]): string[] {
  const covered = new Set(evidence.flatMap((e) => contentStems(e.sentence)));
  return unique(terms.filter((t) => !covered.has(stem(t)) && termCoverage([stem(t)], [...covered]) === 0 && words(t).length));
}
