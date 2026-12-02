import { describe, expect, it } from 'vitest';
import { apa, bibtex, shortAuthor, toMarkdown } from '../../src/core/cite';
import { plan } from '../../src/core/planner';
import type { DraftSentence, Source } from '../../src/core/types';

describe('plan', () => {
  it('keeps content words and adds PubMed for biomedical questions', () => {
    const p = plan('Does sleep deprivation impair working memory?');
    expect(p.terms).toEqual(['sleep', 'deprivation', 'impair', 'working', 'memory']);
    expect(p.biomedical).toBe(true);
    expect(p.tools).toContain('europepmc');
  });
  it('skips PubMed for non-biomedical questions', () => {
    const p = plan('Do purple keyboards make programmers type faster?');
    expect(p.biomedical).toBe(false);
    expect(p.tools).toEqual(['openalex', 'crossref']);
  });
  it('keeps the most repeated words of a long draft, in reading order', () => {
    const p = plan('Caffeine caffeine caffeine helps. Sleep sleep matters. Alpha beta gamma delta epsilon zeta eta theta.', 3);
    expect(p.terms).toEqual(['caffeine', 'helps', 'sleep']);
  });
  it('returns no terms for an empty question', () => {
    expect(plan('  what is it?  ').terms).toEqual([]);
  });
});

const src = (authors: string[]): Source => ({
  key: '10.1/x', origin: 'crossref', seenIn: ['crossref'], title: 'Sleep {and} memory', authors, year: 2021, venue: 'Sleep', doi: '10.1/x', url: 'https://doi.org/10.1/x', abstract: '', citedBy: 0,
});
const sent = (text: string, verdict: DraftSentence['check']['verdict'], cites: number[], question: string | null = null): DraftSentence => ({
  text, cites, question, author: 'model', check: { verdict, coverage: 1, evidence: null, reasons: [], parts: [], cites },
});

describe('citations', () => {
  it('formats short author names', () => {
    expect(shortAuthor(src([]))).toBe('Sleep');
    expect(shortAuthor(src(['Ada Lovelace']))).toBe('Lovelace');
    expect(shortAuthor(src(['Ada Lovelace', 'Alan Turing']))).toBe('Lovelace & Turing');
    expect(shortAuthor(src(['A X', 'B Y', 'C Z']))).toBe('X et al.');
  });
  it('formats APA and BibTeX', () => {
    expect(apa(src(['Ada Lovelace']))).toBe('Ada Lovelace (2021). Sleep {and} memory. Sleep. https://doi.org/10.1/x');
    const b = bibtex(src(['Ada Lovelace']), 1);
    expect(b).toMatch(/^@article\{Lovelace2021_1,/);
    expect(b).toContain('title = {Sleep and memory}');
    expect(b).toContain('doi = {10.1/x}');
  });
  it('exports only supported sentences as prose and the rest as questions', () => {
    const md = toMarkdown('Q?', [sent('Sleep loss impairs memory.', 'supported', [1]), sent('Coffee cures it.', 'unsupported', [], 'Is there a source showing that coffee cures it?')], [src(['Ada Lovelace'])]);
    expect(md).toContain('Sleep loss impairs memory. [1]');
    expect(md).not.toContain('Coffee cures it.');
    expect(md).toContain('- Is there a source showing that coffee cures it?');
    expect(md).toContain('[1] Ada Lovelace (2021)');
  });
  it('says so when nothing could be grounded', () => {
    expect(toMarkdown('Q?', [], [])).toContain('No sentence could be grounded');
  });
});
