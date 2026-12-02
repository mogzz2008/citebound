import { describe, expect, it } from 'vitest';
import { Bm25 } from '../../src/core/bm25';

describe('Bm25', () => {
  const docs = [['sleep', 'memory', 'memory'], ['sleep', 'diet'], ['exercise', 'heart'], []];
  const bm = new Bm25(docs);
  it('ranks the best match first and drops non-matches', () => {
    const r = bm.rank(['memory', 'sleep']);
    expect(r.map((x) => x.index)).toEqual([0, 1]);
  });
  it('gives rare terms more weight', () => {
    expect(bm.idf('heart')).toBeGreaterThan(bm.idf('sleep'));
  });
  it('scores empty docs as zero', () => {
    expect(bm.score(['sleep'], 3)).toBe(0);
    expect(new Bm25([]).rank(['x'])).toEqual([]);
  });
});
