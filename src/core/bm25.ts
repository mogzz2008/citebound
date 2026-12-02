/** Okapi BM25 over pre-tokenised documents. Small and allocation-light; good enough for a few hundred sentences. */
export interface Bm25Options {
  k1?: number;
  b?: number;
}

export class Bm25 {
  private readonly docs: string[][];
  private readonly df = new Map<string, number>();
  private readonly avgLen: number;
  private readonly k1: number;
  private readonly b: number;

  constructor(docs: string[][], opts: Bm25Options = {}) {
    this.docs = docs;
    this.k1 = opts.k1 ?? 1.2;
    this.b = opts.b ?? 0.75;
    let total = 0;
    for (const d of docs) {
      total += d.length;
      for (const t of new Set(d)) this.df.set(t, (this.df.get(t) ?? 0) + 1);
    }
    this.avgLen = docs.length ? total / docs.length : 0;
  }

  idf(term: string): number {
    const n = this.docs.length;
    const df = this.df.get(term) ?? 0;
    return Math.log(1 + (n - df + 0.5) / (df + 0.5));
  }

  score(query: string[], index: number): number {
    const doc = this.docs[index];
    if (!doc || doc.length === 0) return 0;
    const tf = new Map<string, number>();
    for (const t of doc) tf.set(t, (tf.get(t) ?? 0) + 1);
    let s = 0;
    for (const q of new Set(query)) {
      const f = tf.get(q);
      if (!f) continue;
      const norm = this.k1 * (1 - this.b + (this.b * doc.length) / (this.avgLen || 1));
      s += this.idf(q) * ((f * (this.k1 + 1)) / (f + norm));
    }
    return s;
  }

  rank(query: string[]): { index: number; score: number }[] {
    return this.docs
      .map((_, index) => ({ index, score: this.score(query, index) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score);
  }
}
