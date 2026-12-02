import type { Check, ClausePart, Evidence, Verdict } from './types';
import type { Passage } from './evidence';
import { contentStems, numbers, opposed, unique } from './text';

export const SUPPORTED = 0.6;
export const WEAK = 0.4;

const SEVERITY: Record<Verdict, number> = { supported: 0, weak: 1, unsupported: 2, contradicted: 3 };

/** Split a compound sentence into clauses that each make one checkable claim. */
export function splitClauses(claim: string): string[] {
  const raw = claim
    .split(/\s*[;:]\s+|,\s+(?:and|but|while|whereas|though|although|yet)\s+|\s+(?:but|whereas|although|though)\s+|,\s+(?=(?:and|however)\b)/i)
    .map((s) => s.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const c of raw) {
    if (out.length && contentStems(c).length < 3) out[out.length - 1] += `, ${c}`;
    else if (!out.length || contentStems(out[out.length - 1]).length >= 3) out.push(c);
    else out[out.length - 1] += `, ${c}`;
  }
  return out.length ? out : [claim];
}

interface Match {
  p: Passage;
  cov: number;
  missingNums: string[];
  opp: boolean;
}

/** Best single source sentence for one clause. */
function bestMatch(clause: string, candidates: Passage[]): Match | null {
  const c = unique(contentStems(clause));
  if (!c.length) return null;
  const nums = numbers(clause);
  let best: (Match & { rank: number }) | null = null;
  let opposing: Match | null = null;
  for (const p of candidates) {
    const set = new Set(p.stems);
    const cov = c.filter((t) => set.has(t)).length / c.length;
    if (cov < 0.15) continue;
    const pn = numbers(p.sentence);
    const missingNums = nums.filter((n) => !pn.includes(n));
    const opp = cov >= WEAK && opposed(clause, p.sentence);
    const m = { p, cov, missingNums, opp };
    if (opp && cov >= SUPPORTED && (!opposing || cov > opposing.cov)) opposing = m;
    const rank = cov - missingNums.length * 0.25 - (opp ? 0.5 : 0);
    if (!best || rank > best.rank) best = { ...m, rank };
  }
  // A well-matching source that points the other way outweighs a loose agreeing match.
  if (opposing && best && !(best.cov >= SUPPORTED && !best.missingNums.length && !best.opp)) return opposing;
  return best;
}

function verdictOf(m: Match | null): Verdict {
  if (!m) return 'unsupported';
  if (m.opp) return 'contradicted';
  if (m.cov >= SUPPORTED && !m.missingNums.length) return 'supported';
  if (m.cov >= WEAK && !m.missingNums.length) return 'weak';
  return 'unsupported';
}

const toEvidence = (m: Match): Evidence => ({ ref: m.p.ref, sourceKey: m.p.sourceKey, sentence: m.p.sentence, score: Number(m.cov.toFixed(3)) });

/**
 * Citation-alignment check, clause by clause. A clause is supported only if one retrieved sentence covers
 * most of its content words, repeats every number it commits to, and does not point the opposite way.
 * The sentence's verdict is its weakest clause. Cited sources are tried first; with `fallback`, a clause
 * the cited source cannot carry may be re-cited to another retrieved source (and the reason says so).
 */
export function checkClaim(claim: string, pool: Passage[], restrictTo?: number[], fallback = true): Check {
  const stems = unique(contentStems(claim));
  if (!stems.length) return { verdict: 'unsupported', coverage: 0, evidence: null, reasons: ['No checkable content'], parts: [], cites: [] };
  if (!pool.length) return { verdict: 'unsupported', coverage: 0, evidence: null, reasons: ['No retrieved text to check against'], parts: [], cites: [] };
  const cited = restrictTo && restrictTo.length ? pool.filter((p) => restrictTo.includes(p.ref)) : pool;

  const parts: ClausePart[] = [];
  const reasons: string[] = [];
  const cites = new Set<number>();
  let weighted = 0;
  let total = 0;
  for (const clause of splitClauses(claim)) {
    let m = bestMatch(clause, cited);
    let v = verdictOf(m);
    if (v !== 'supported' && fallback && cited !== pool) {
      const alt = bestMatch(clause, pool);
      const av = verdictOf(alt);
      if (alt && SEVERITY[av] < SEVERITY[v]) {
        reasons.push(`Re-cited “${short(clause)}” to [${alt.p.ref}]`);
        m = alt;
        v = av;
      }
    }
    const n = unique(contentStems(clause)).length;
    weighted += (m?.cov ?? 0) * n;
    total += n;
    if (m && (v === 'supported' || v === 'weak')) cites.add(m.p.ref);
    parts.push({ text: clause, verdict: v, coverage: Number((m?.cov ?? 0).toFixed(3)), evidence: m && m.cov >= 0.2 ? toEvidence(m) : null });
    if (m) {
      if (m.missingNums.length) reasons.push(`Number${m.missingNums.length > 1 ? 's' : ''} ${m.missingNums.join(', ')} not in the source`);
      if (m.opp) reasons.push(`[${m.p.ref}] points the opposite way`);
    }
  }
  const verdict = parts.reduce<Verdict>((w, p) => (SEVERITY[p.verdict] > SEVERITY[w] ? p.verdict : w), 'supported');
  const worst = parts.find((p) => p.verdict === verdict) ?? parts[0];
  const coverage = total ? weighted / total : 0;
  const lead = parts.length > 1
    ? `${parts.filter((p) => p.verdict === 'supported').length} of ${parts.length} clauses supported`
    : `${Math.round(coverage * 100)}% of key terms found${worst.evidence ? ` in [${worst.evidence.ref}]` : ''}`;
  return {
    verdict,
    coverage: Number(coverage.toFixed(3)),
    evidence: (verdict === 'supported' ? parts[0].evidence : worst.evidence) ?? parts.find((p) => p.evidence)?.evidence ?? null,
    reasons: [lead, ...unique(reasons)],
    parts,
    cites: [...cites].sort((a, b) => a - b),
  };
}

function short(s: string): string {
  const w = s.split(/\s+/);
  return w.length > 7 ? `${w.slice(0, 7).join(' ')}…` : s;
}
