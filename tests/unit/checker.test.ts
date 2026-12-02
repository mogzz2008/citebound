import { describe, expect, it } from 'vitest';
import { checkClaim, splitClauses } from '../../src/core/checker';
import { passages } from '../../src/core/evidence';
import type { Source } from '../../src/core/types';

const s = (abstract: string, key: string): Source => ({
  key, origin: 'openalex', seenIn: ['openalex'], title: key, authors: ['A B'], year: 2021, venue: '', doi: null, url: 'https://x', abstract, citedBy: 0,
});
const pool = passages([
  s('Sleep deprivation significantly impaired working memory accuracy in 40 healthy adults. Reaction times were unaffected by the manipulation overall.', 'a'),
  s('Caffeine improved alertness after one night without sleep in young adults. Caffeine did not restore working memory accuracy after sleep loss.', 'b'),
]);

describe('checkClaim', () => {
  it('supports a faithful restatement', () => {
    const c = checkClaim('Sleep deprivation impaired working memory accuracy.', pool);
    expect(c.verdict).toBe('supported');
    expect(c.cites).toEqual([1]);
    expect(c.evidence?.ref).toBe(1);
  });
  it('rejects a number the source never states', () => {
    const c = checkClaim('Sleep deprivation impaired working memory accuracy in 90 adults.', pool);
    expect(c.verdict).toBe('unsupported');
    expect(c.reasons.join(' ')).toMatch(/90 not in the source/);
  });
  it('accepts a number the source states', () => {
    expect(checkClaim('Sleep deprivation impaired working memory accuracy in 40 healthy adults.', pool).verdict).toBe('supported');
  });
  it('flags a claim that points the opposite way', () => {
    const c = checkClaim('Sleep deprivation improved working memory accuracy.', pool);
    expect(c.verdict).toBe('contradicted');
    expect(c.reasons.join(' ')).toMatch(/opposite/);
  });
  it('marks unrelated claims unsupported', () => {
    const c = checkClaim('Purple keyboards make programmers type faster.', pool);
    expect(c.verdict).toBe('unsupported');
    expect(c.cites).toEqual([]);
  });
  it('is only as strong as its weakest clause', () => {
    const c = checkClaim('Sleep deprivation impaired working memory accuracy in healthy adults, but purple keyboards make programmers type faster.', pool);
    expect(c.parts).toHaveLength(2);
    expect(c.parts[0].verdict).toBe('supported');
    expect(c.verdict).toBe('unsupported');
  });
  it('re-cites a clause to the source that actually carries it', () => {
    const c = checkClaim('Caffeine improved alertness after one night without sleep.', pool, [1]);
    expect(c.verdict).toBe('supported');
    expect(c.cites).toEqual([2]);
    expect(c.reasons.join(' ')).toMatch(/Re-cited/);
  });
  it('does not re-cite when fallback is off', () => {
    expect(checkClaim('Caffeine improved alertness after one night without sleep.', pool, [1], false).verdict).not.toBe('supported');
  });
  it('handles empty claims and empty pools', () => {
    expect(checkClaim('the and of', pool).verdict).toBe('unsupported');
    expect(checkClaim('Sleep matters.', []).reasons[0]).toMatch(/No retrieved text/);
  });
});

describe('splitClauses', () => {
  it('splits on contrastive joints and merges tiny fragments', () => {
    expect(splitClauses('Sleep loss impaired working memory; caffeine restored alertness in adults')).toHaveLength(2);
    expect(splitClauses('Sleep loss impaired accuracy, but not speed.')).toHaveLength(1);
  });
});
