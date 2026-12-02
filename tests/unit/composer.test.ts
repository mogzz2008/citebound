import { describe, expect, it } from 'vitest';
import { composeExtractive } from '../../src/core/composer';
import type { Evidence } from '../../src/core/types';

const e = (ref: number, sentence: string, score: number): Evidence => ({ ref, sourceKey: `k${ref}`, sentence, score });

describe('composeExtractive', () => {
  it('quotes evidence verbatim with its citation and avoids near-duplicates', () => {
    const out = composeExtractive([
      e(1, 'Sleep deprivation impaired working memory accuracy.', 5),
      e(2, 'Sleep deprivation impaired working memory accuracy.', 4.9),
      e(3, 'Caffeine improved alertness after sleep loss.', 3),
    ], 3);
    expect(out.map((p) => p.cites[0])).toEqual([1, 3]);
    expect(out[0].text).toBe('Sleep deprivation impaired working memory accuracy.');
  });
  it('returns nothing for no evidence', () => {
    expect(composeExtractive([])).toEqual([]);
  });
});
