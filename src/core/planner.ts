import type { Plan, SourceOrigin } from './types';
import { STOPWORDS, normalizeSpace, unique, words } from './text';

const BIOMED = [
  'patient', 'clinical', 'disease', 'drug', 'dose', 'therapy', 'treatment', 'trial', 'cancer', 'tumor', 'tumour', 'covid', 'vaccine',
  'virus', 'infection', 'sleep', 'brain', 'neural', 'cognitive', 'cognition', 'memory', 'depression', 'anxiety', 'diet', 'exercise',
  'obesity', 'diabetes', 'blood', 'heart', 'cardio', 'gene', 'genetic', 'protein', 'cell', 'health', 'mental', 'stroke', 'pain',
  'caffeine', 'alcohol', 'smoking', 'nutrition', 'pregnan', 'child', 'adolescent', 'insulin', 'microbiome', 'antibiotic', 'surgery',
  'hospital', 'mortality', 'medic', 'symptom', 'adhd', 'autism', 'dementia', 'alzheimer', 'stress', 'hormone', 'muscle',
];

/** Turn a question (or a pasted draft) into search terms, a query and the set of tools worth calling. */
export function plan(input: string, maxTerms = 7): Plan {
  const question = normalizeSpace(input);
  const counts = new Map<string, number>();
  const order: string[] = [];
  for (const w of words(question)) {
    for (const part of w.split('-')) {
      if (part.length < 3 || STOPWORDS.has(part) || /^\d+$/.test(part)) continue;
      if (!counts.has(part)) order.push(part);
      counts.set(part, (counts.get(part) ?? 0) + 1);
    }
  }
  // For long drafts keep the most repeated words, preserving first-seen order among ties.
  const ranked = order
    .map((w, i) => ({ w, i, c: counts.get(w) ?? 0 }))
    .sort((a, b) => b.c - a.c || a.i - b.i)
    .slice(0, maxTerms)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.w);
  const terms = unique(ranked);
  const biomedical = terms.some((t) => BIOMED.some((b) => t.startsWith(b)));
  const tools: SourceOrigin[] = biomedical ? ['openalex', 'europepmc', 'crossref'] : ['openalex', 'crossref'];
  return { question, terms, query: terms.join(' '), biomedical, tools };
}
