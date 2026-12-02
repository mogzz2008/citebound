import { describe, expect, it } from 'vitest';
import { contentStems, numbers, opposed, polarity, sentences, stem, stripMarkup, toQuestion } from '../../src/core/text';

describe('stem', () => {
  it('maps inflections to one stem', () => {
    expect(stem('impairs')).toBe(stem('impaired'));
    expect(stem('studies')).toBe('study');
    expect(stem('memories')).toBe(stem('memory'));
    expect(stem('deprivation')).toBe(stem('deprivations'));
  });
  it('leaves short words alone', () => {
    expect(stem('is')).toBe('is');
    expect(stem('sad')).toBe('sad');
  });
});

describe('sentences', () => {
  it('does not split on et al., decimals or initials', () => {
    const s = sentences('Smith et al. found a 2.5 point drop. J. Doe disagreed! Was it real? Yes.');
    expect(s).toEqual(['Smith et al. found a 2.5 point drop.', 'J. Doe disagreed!', 'Was it real?', 'Yes.']);
  });
  it('handles empty input', () => {
    expect(sentences('   ')).toEqual([]);
  });
});

describe('contentStems', () => {
  it('drops stopwords, negators and bare numbers, splits hyphens', () => {
    expect(contentStems('The sleep-deprived group did not improve in 2020')).toEqual(['sleep', 'depriv', 'group', 'improv']);
  });
});

describe('numbers', () => {
  it('extracts percentages, decimals and thousands', () => {
    expect(numbers('a 40% drop, 2.5 points and 1,200 people')).toEqual(['40%', '2.5', '1200']);
  });
});

describe('polarity and opposition', () => {
  it('reads direction', () => {
    expect(polarity('Sleep loss impairs memory').direction).toBe(-1);
    expect(polarity('Exercise improves memory').direction).toBe(1);
    expect(polarity('Sleep loss did not impair memory').negated).toBe(true);
    expect(polarity('There was no significant difference between groups').negated).toBe(true);
  });
  it('scopes negation to the effect word', () => {
    const p = polarity('Deficits are not caused solely by the cortex');
    expect(p.direction).toBe(-1);
    expect(p.negated).toBe(false);
  });
  it('detects opposite claims and null-vs-effect', () => {
    expect(opposed('Sleep deprivation improves working memory', 'Sleep deprivation impairs working memory')).toBe(true);
    expect(opposed('Sleep deprivation impairs working memory', 'Sleep deprivation did not impair working memory speed')).toBe(true);
    expect(opposed('Sleep deprivation impairs memory', 'Sleep deprivation reduces memory accuracy')).toBe(false);
    expect(opposed('Caffeine is popular', 'Memory is complex')).toBe(false);
  });
});

describe('stripMarkup', () => {
  it('removes JATS tags, titles and entities', () => {
    expect(stripMarkup('<jats:title>Abstract</jats:title><jats:p>Sleep &amp; memory &lt;3</jats:p>')).toBe('Sleep & memory <3');
  });
});

describe('toQuestion', () => {
  it('turns a claim into the question it raises', () => {
    expect(toQuestion('Coffee fully reverses the deficit. [2]')).toBe('Is there a source showing that coffee fully reverses the deficit?');
    expect(toQuestion('fMRI shows X.')).toBe('Is there a source showing that fMRI shows X?');
    expect(toQuestion('')).toBe('');
  });
});
