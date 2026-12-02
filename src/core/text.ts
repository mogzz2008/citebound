/** Small, dependency-free text utilities used by ranking, evidence extraction and the checker. */

export const STOPWORDS = new Set(
  (
    'a an the and or but if then than that this these those there their they them it its is are was were be been being ' +
    'of in on at to for from by with as into onto over under about after before between through during without within ' +
    'do does did done doing have has had having can could should would may might must will shall not no nor ' +
    'what which who whom whose when where why how whether i we you he she our your his her my me us ' +
    'also such so very more most less least much many some any each other both all only own same just too ' +
    'study studies result results paper article research evidence show shows showed shown found find finding findings ' +
    'suggest suggests suggested report reports reported indicate indicates indicated using use used based however ' +
    'here aim aims objective objectives method methods conclusion conclusions background purpose present investigate investigated examine examined'
  ).split(/\s+/),
);

/** Words that flip the direction of a claim. */
const NEGATORS = new Set(['not', 'no', 'never', 'without', 'neither', 'nor', 'lack', 'lacks', 'absence', 'unaffected', 'unchanged', 'nonsignificant', 'insignificant', 'fail', 'fails', 'failed']);
const UP = ['increas', 'improv', 'enhanc', 'higher', 'elevat', 'boost', 'greater', 'rais', 'benefit', 'strengthen', 'promot', 'facilitat', 'gain'];
const DOWN = ['decreas', 'reduc', 'impair', 'lower', 'declin', 'wors', 'deficit', 'disrupt', 'diminish', 'weaken', 'harm', 'degrad', 'deteriorat', 'loss', 'hinder', 'suppress'];

export function normalizeSpace(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/** Strip JATS / HTML tags that Crossref and Europe PMC leave in abstracts. */
export function stripMarkup(s: string): string {
  return normalizeSpace(
    s
      .replace(/<jats:title>[^<]*<\/jats:title>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/^\s*(abstract|summary)\s*[:.]?\s*/i, ''),
  );
}

/** Light suffix-stripping stemmer: consistent on both sides of a comparison, which is all we need. */
export function stem(word: string): string {
  let w = word.toLowerCase();
  if (w.length <= 3) return w;
  const rules: [RegExp, string][] = [
    [/ies$/, 'y'],
    [/(ss)es$/, '$1'],
    [/([^s])s$/, '$1'],
    [/ational$/, 'ate'],
    [/ization$/, 'ize'],
    [/(ment|ness|ful|ly)$/, ''],
    [/(ing|ed)$/, ''],
    [/(ation|ions?)$/, ''],
    [/e$/, ''],
  ];
  for (const [re, rep] of rules) {
    const next = w.replace(re, rep);
    if (next !== w && next.length >= 3) w = next;
  }
  return w;
}

export function words(s: string): string[] {
  return s.toLowerCase().match(/[a-z0-9][a-z0-9'-]*/g)?.map((w) => w.replace(/'s$/, '').replace(/'/g, '')) ?? [];
}

/** Content stems: lowercase, no stopwords, stemmed. Hyphenated words are split. */
export function contentStems(s: string): string[] {
  const out: string[] = [];
  for (const w of words(s)) {
    for (const part of w.split('-')) {
      if (part.length < 2 || STOPWORDS.has(part) || NEGATORS.has(part)) continue;
      if (/^\d+$/.test(part)) continue;
      out.push(stem(part));
    }
  }
  return out;
}

/** Numbers that a claim commits to ("40%", "2.5", "1,200"). */
export function numbers(s: string): string[] {
  return (s.match(/\d+(?:[.,]\d+)*\s?%?/g) ?? []).map((n) => n.replace(/[\s,]/g, ''));
}

const ABBREV = /\b(?:e\.g|i\.e|et al|vs|fig|figs|approx|ca|no|dr|mr|ms|prof|cf|resp)\.$/i;

/** Sentence splitter that survives "et al.", decimals and initials. */
export function sentences(text: string): string[] {
  const clean = normalizeSpace(text);
  if (!clean) return [];
  const out: string[] = [];
  let buf = '';
  const parts = clean.split(/(?<=[.!?])\s+(?=[A-Z0-9(“"])/);
  for (const p of parts) {
    buf = buf ? `${buf} ${p}` : p;
    if (ABBREV.test(buf) || /\b[A-Z]\.$/.test(buf)) continue;
    out.push(buf);
    buf = '';
  }
  if (buf) out.push(buf);
  return out.map((s) => s.trim()).filter((s) => s.length > 0);
}

export interface Polarity {
  /** Direction of the effects stated without negation: +1 up / better, -1 down / worse, 0 none. */
  direction: -1 | 0 | 1;
  /** True when the text states a null effect ("did not impair", "no significant difference", "unaffected"). */
  negated: boolean;
  /** Direction of the negated effect (0 when the null is generic). */
  nullDirection: -1 | 0 | 1;
}

const NULL_WORDS = new Set(['unaffected', 'unchanged', 'intact', 'preserved', 'comparable', 'similar']);

function dirOf(w: string): -1 | 0 | 1 {
  if (UP.some((u) => w.startsWith(u))) return 1;
  if (DOWN.some((d) => w.startsWith(d))) return -1;
  return 0;
}

/** Direction of a claim, with negation scoped to the three words before each effect word. */
export function polarity(s: string): Polarity {
  const ws = words(s);
  let up = 0;
  let down = 0;
  let negated = false;
  let nullDirection: -1 | 0 | 1 = 0;
  ws.forEach((w, i) => {
    if (NULL_WORDS.has(w)) negated = true;
    const d = dirOf(w);
    if (!d) return;
    const window = ws.slice(Math.max(0, i - 3), i);
    if (window.some((x) => NEGATORS.has(x) || x.endsWith("n't"))) {
      negated = true;
      nullDirection = d;
    } else if (d > 0) up++;
    else down++;
  });
  if (/\bno (?:significant |statistically significant |reliable |measurable )?(?:effect|difference|association|change|improvement|impairment|benefit)/i.test(s)) negated = true;
  const direction: -1 | 0 | 1 = up > down ? 1 : down > up ? -1 : 0;
  return { direction, negated, nullDirection };
}

/** True when two statements about the same thing point in opposite directions (or one says "no effect"). */
export function opposed(a: string, b: string): boolean {
  const pa = polarity(a);
  const pb = polarity(b);
  if (pa.direction !== 0 && pb.direction !== 0 && pa.direction !== pb.direction) return true;
  const nullVs = (x: Polarity, y: Polarity): boolean =>
    x.direction !== 0 && y.negated && y.direction === 0 && (y.nullDirection === 0 || y.nullDirection === x.direction);
  return nullVs(pa, pb) || nullVs(pb, pa);
}

export function unique<T>(xs: T[]): T[] {
  return [...new Set(xs)];
}

/** Turn a statement that could not be grounded into the question the writer still has to answer. */
export function toQuestion(statement: string): string {
  const s = normalizeSpace(statement).replace(/\s*\[\d+(?:\s*,\s*\d+)*\]/g, '').replace(/[.!?]+$/, '');
  if (!s) return '';
  const lowered = /^[A-Z][a-z]/.test(s) && !/^[A-Z][a-z]+[A-Z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
  return `Is there a source showing that ${lowered}?`;
}
