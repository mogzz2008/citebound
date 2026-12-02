import { describe, expect, it } from 'vitest';
import { cleanSentence, evidenceWeight, passages, selectEvidence } from '../../src/core/evidence';
import type { Source } from '../../src/core/types';

const s = (abstract: string, key = 'a'): Source => ({
  key, origin: 'openalex', seenIn: ['openalex'], title: key, authors: ['A B'], year: 2021, venue: '', doi: null, url: 'https://x', abstract, citedBy: 0,
});

describe('cleanSentence', () => {
  it('strips section labels, including combined ones', () => {
    expect(cleanSentence('Background/Objectives: Sleep loss impairs memory.')).toBe('Sleep loss impairs memory.');
    expect(cleanSentence('RESULTS: Sleep loss impairs memory.')).toBe('Sleep loss impairs memory.');
    expect(cleanSentence('Background Sleep loss impairs memory.')).toBe('Sleep loss impairs memory.');
    expect(cleanSentence('Results show that sleep loss impairs memory.')).toBe('Results show that sleep loss impairs memory.');
  });
});

describe('selectEvidence', () => {
  const sources = [
    s('The present study investigated whether sleep deprivation affects working memory in adults. Results showed that sleep deprivation significantly impaired working memory accuracy in adults.', 'a'),
    s('Sleep deprivation impaired working memory in rats after twelve hours. Sleep deprivation impaired working memory again in a second task with rats. Sleep deprivation impaired working memory a third time in rats.', 'b'),
    s('Diet quality was unrelated to anything measured in this cohort of office workers.', 'c'),
  ];
  const pool = passages(sources);
  it('prefers findings over aims', () => {
    expect(evidenceWeight('The present study investigated X.')).toBeLessThan(1);
    const ev = selectEvidence('Does sleep deprivation impair working memory?', pool);
    const fromA = ev.filter((e) => e.ref === 1);
    expect(fromA[0].sentence).toMatch(/^Results showed/);
  });
  it('caps sentences per source and skips off-topic sources', () => {
    const ev = selectEvidence('sleep deprivation working memory', pool, { perSource: 2 });
    expect(ev.filter((e) => e.ref === 2)).toHaveLength(2);
    expect(ev.some((e) => e.ref === 3)).toBe(false);
  });
  it('returns nothing for an empty query or pool', () => {
    expect(selectEvidence('the of and', pool)).toEqual([]);
    expect(selectEvidence('sleep', [])).toEqual([]);
  });
});
