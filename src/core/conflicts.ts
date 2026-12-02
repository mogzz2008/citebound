import type { Conflict, Evidence } from './types';
import { evidenceWeight } from './evidence';
import { contentStems, opposed, words, stem } from './text';

/** Pairs of evidence from different sources that talk about the same thing in opposite directions. */
export function findConflicts(evidence: Evidence[], minShared = 3): Conflict[] {
  const out: Conflict[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < evidence.length; i++) {
    for (let j = i + 1; j < evidence.length; j++) {
      const a = evidence[i];
      const b = evidence[j];
      if (a.ref === b.ref || evidenceWeight(a.sentence) < 1 || evidenceWeight(b.sentence) < 1) continue;
      const sb = new Set(contentStems(b.sentence));
      const shared = [...new Set(contentStems(a.sentence))].filter((t) => sb.has(t));
      if (shared.length < minShared || !opposed(a.sentence, b.sentence)) continue;
      const pair = [a.ref, b.ref].sort().join('-');
      if (seen.has(pair)) continue;
      seen.add(pair);
      // map stems back to readable words from sentence a
      const topic: string[] = [];
      for (const w of words(a.sentence)) {
        if (shared.includes(stem(w)) && !topic.includes(w)) topic.push(w);
        if (topic.length >= 4) break;
      }
      out.push({ a, b, topic });
    }
  }
  return out.slice(0, 3);
}
