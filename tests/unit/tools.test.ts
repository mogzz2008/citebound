import { describe, expect, it } from 'vitest';
import { crossrefUrl, parseCrossref } from '../../src/tools/crossref';
import { europePmcUrl, parseEuropePmc } from '../../src/tools/europepmc';
import { openAlexUrl, parseOpenAlex, rebuildAbstract } from '../../src/tools/openalex';
import { fixture } from './helpers';

describe('OpenAlex adapter', () => {
  it('rebuilds inverted-index abstracts', () => {
    expect(rebuildAbstract({ memory: [2], Sleep: [0], helps: [1] })).toBe('Sleep helps memory');
    expect(rebuildAbstract(null)).toBe('');
  });
  it('parses a recorded response', () => {
    const s = parseOpenAlex(fixture('openalex-sleep.json'));
    expect(s.length).toBeGreaterThan(5);
    expect(s[0]).toMatchObject({ origin: 'openalex', seenIn: ['openalex'] });
    expect(s.every((x) => x.title && x.url.startsWith('http'))).toBe(true);
    expect(s.filter((x) => x.abstract.length > 100).length).toBeGreaterThan(5);
    expect(s.filter((x) => x.doi).every((x) => x.key === x.doi && !x.doi?.startsWith('http'))).toBe(true);
  });
  it('rejects the wrong shape', () => {
    expect(() => parseOpenAlex({ nope: 1 })).toThrow(/results/);
  });
  it('builds a filtered, field-limited URL', () => {
    const u = new URL(openAlexUrl('sleep memory'));
    expect(u.searchParams.get('search')).toBe('sleep memory');
    expect(u.searchParams.get('filter')).toBe('has_abstract:true');
  });
});

describe('Crossref adapter', () => {
  it('parses JATS abstracts to plain text', () => {
    const s = parseCrossref(fixture('crossref-sleep.json'));
    expect(s.length).toBeGreaterThan(5);
    expect(s.some((x) => /<jats/.test(x.abstract))).toBe(false);
    expect(s[0].url).toMatch(/^https:\/\/doi\.org\//);
  });
  it('rejects the wrong shape', () => {
    expect(() => parseCrossref({})).toThrow(/items/);
  });
  it('asks only for works with abstracts', () => {
    expect(new URL(crossrefUrl('x')).searchParams.get('filter')).toBe('has-abstract:true');
  });
});

describe('Europe PMC adapter', () => {
  it('parses PubMed records', () => {
    const s = parseEuropePmc(fixture('epmc-sleep.json'));
    expect(s.length).toBeGreaterThan(5);
    expect(s.every((x) => x.origin === 'europepmc' && x.year !== null)).toBe(true);
    expect(s.every((x) => !x.title.endsWith('.'))).toBe(true);
  });
  it('rejects the wrong shape', () => {
    expect(() => parseEuropePmc({ resultList: {} })).toThrow(/result/);
  });
  it('restricts to MEDLINE with abstracts', () => {
    expect(new URL(europePmcUrl('sleep')).searchParams.get('query')).toBe('(sleep) AND SRC:MED AND HAS_ABSTRACT:Y');
  });
});
