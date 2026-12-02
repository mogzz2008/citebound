import { describe, expect, it } from 'vitest';
import { findConflicts } from '../../src/core/conflicts';
import type { Evidence } from '../../src/core/types';

const e = (ref: number, sentence: string): Evidence => ({ ref, sourceKey: `k${ref}`, sentence, score: 1 });

describe('findConflicts', () => {
  it('pairs opposite findings from different sources', () => {
    const c = findConflicts([
      e(1, 'Results showed that sleep deprivation significantly impaired working memory in adults.'),
      e(2, 'Sleep deprivation did not impair working memory in adults, we found.'),
      e(3, 'Caffeine is a common stimulant in adults worldwide.'),
    ]);
    expect(c).toHaveLength(1);
    expect([c[0].a.ref, c[0].b.ref]).toEqual([1, 2]);
    expect(c[0].topic).toContain('sleep');
  });
  it('ignores agreement, same-source pairs and study aims', () => {
    expect(findConflicts([e(1, 'Sleep deprivation impaired working memory accuracy.'), e(2, 'Sleep deprivation reduced working memory accuracy.')])).toEqual([]);
    expect(findConflicts([e(1, 'Sleep deprivation impaired working memory.'), e(1, 'Sleep deprivation did not impair working memory.')])).toEqual([]);
    expect(findConflicts([e(1, 'Sleep deprivation impaired working memory.'), e(2, 'The present study examined whether sleep deprivation did not impair working memory.')])).toEqual([]);
  });
});
