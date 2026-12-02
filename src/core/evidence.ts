import { Bm25 } from './bm25';
import type { Evidence, Source } from './types';
import { contentStems, sentences, stripMarkup, unique } from './text';

export interface Passage {
  ref: number;
  sourceKey: string;
  sentence: string;
  stems: string[];
}

const LABEL_WORDS = /^(?:Background|Introduction|Objectives?|Aims?|Purpose|Methods?|Results?|Conclusions?|Significance|Importance)\s+(?=[A-Z])/;
const AIM = /\b(?:we (?:aimed|investigated|examined|explored|assessed|evaluated|utili[sz]ed|used|review|describe)|this (?:study|paper|review|article) (?:aims|aimed|investigat|examin|explor|review)|the (?:present|current) study|(?:aim|purpose|objective) of this|to (?:explore|investigate|examine|assess|determine) whether)\b/i;
const FINDING = /\b(?:results? (?:show|showed|indicate|suggest|reveal)|we found|was associated|were associated|significant(?:ly)?|conclude|demonstrat|led to|resulted in|compared (?:with|to)|odds ratio|meta-analys)/i;

/** Findings beat aims: a sentence saying what was found is better evidence than one saying what was studied. */
export function evidenceWeight(sentence: string): number {
  let w = 1;
  if (AIM.test(sentence)) w *= 0.35;
  if (FINDING.test(sentence)) w *= 1.25;
  return w;
}

const LABEL_ALT = '(?:background|introduction|objectives?|aims?|purpose|methods?|design|setting|participants|results?|findings|conclusions?|interpretation|significance|discussion|context|importance|main outcome measures?)';
const LABEL = new RegExp(`^${LABEL_ALT}(?:\\s*(?:/|and|&)\\s*${LABEL_ALT})*\\s*[:.]\\s*`, 'i');

/** Clean one abstract sentence: drop section labels and keep readable length. */
export function cleanSentence(s: string): string {
  let out = stripMarkup(s);
  for (let i = 0; i < 2; i++) out = out.replace(LABEL, '').replace(LABEL_WORDS, '');
  out = out.replace(/^(?:[A-Z][A-Z ]{2,30}):\s*/, '');
  return out.trim();
}

/** Every sentence of every abstract, tagged with the reader-facing reference number. */
export function passages(sources: Source[]): Passage[] {
  const out: Passage[] = [];
  sources.forEach((src, i) => {
    for (const raw of sentences(src.abstract)) {
      const sentence = cleanSentence(raw);
      const wc = sentence.split(/\s+/).length;
      if (wc < 6 || wc > 70) continue;
      out.push({ ref: i + 1, sourceKey: src.key, sentence, stems: contentStems(sentence) });
    }
  });
  return out;
}

export function termCoverage(queryStems: string[], stems: string[]): number {
  const q = unique(queryStems);
  if (!q.length) return 0;
  const set = new Set(stems);
  return q.filter((t) => set.has(t)).length / q.length;
}

/** Pick the sentences that actually speak to the question: BM25 + query-term coverage, max per source. */
export function selectEvidence(queryText: string, pool: Passage[], opts: { perSource?: number; max?: number; minCoverage?: number } = {}): Evidence[] {
  const perSource = opts.perSource ?? 2;
  const max = opts.max ?? 10;
  const q = unique(contentStems(queryText));
  const minCoverage = opts.minCoverage ?? (q.length <= 2 ? 0.5 : 0.34);
  if (!q.length || !pool.length) return [];
  const bm = new Bm25(pool.map((p) => p.stems));
  const scored = pool
    .map((p, i) => {
      const cov = termCoverage(q, p.stems);
      return { p, cov, score: bm.score(q, i) * (0.5 + cov) * evidenceWeight(p.sentence) };
    })
    .filter((x) => x.cov >= minCoverage && x.score > 0)
    .sort((a, b) => b.score - a.score);
  const per = new Map<number, number>();
  const out: Evidence[] = [];
  for (const x of scored) {
    const n = per.get(x.p.ref) ?? 0;
    if (n >= perSource) continue;
    per.set(x.p.ref, n + 1);
    out.push({ ref: x.p.ref, sourceKey: x.p.sourceKey, sentence: x.p.sentence, score: Number(x.score.toFixed(3)) });
    if (out.length >= max) break;
  }
  return out;
}
