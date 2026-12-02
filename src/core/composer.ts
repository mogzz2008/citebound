import type { Evidence } from './types';
import { contentStems } from './text';

export interface Proposal {
  text: string;
  cites: number[];
}

function jaccard(a: string[], b: string[]): number {
  const A = new Set(a);
  const B = new Set(b);
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / Math.max(1, A.size + B.size - inter);
}

/**
 * Extractive composer: no model, no paraphrase. Picks diverse, high-scoring evidence (MMR) and
 * quotes it with its citation. Used when the model is off, rate-limited, or returns junk.
 */
export function composeExtractive(evidence: Evidence[], max = 4, lambda = 0.7): Proposal[] {
  const pool = evidence.map((e) => ({ e, stems: contentStems(e.sentence) }));
  const top = Math.max(...pool.map((p) => p.e.score), 1);
  const chosen: typeof pool = [];
  while (chosen.length < max && pool.length) {
    let bestI = -1;
    let bestV = -Infinity;
    pool.forEach((p, i) => {
      const sim = chosen.length ? Math.max(...chosen.map((c) => jaccard(c.stems, p.stems))) : 0;
      const sameSource = chosen.some((c) => c.e.ref === p.e.ref) ? 0.15 : 0;
      const v = lambda * (p.e.score / top) - (1 - lambda) * sim - sameSource;
      if (v > bestV) {
        bestV = v;
        bestI = i;
      }
    });
    const [pick] = pool.splice(bestI, 1);
    if (chosen.some((c) => jaccard(c.stems, pick.stems) > 0.6)) continue;
    chosen.push(pick);
  }
  return chosen.map((c) => ({ text: c.e.sentence.replace(/\s+$/, ''), cites: [c.e.ref] }));
}
