import type { DraftSentence, Source } from './types';

export function shortAuthor(s: Source): string {
  const last = (n: string): string => n.trim().split(/\s+/).pop() ?? n;
  if (!s.authors.length) return s.venue || 'Anonymous';
  if (s.authors.length === 1) return last(s.authors[0]);
  if (s.authors.length === 2) return `${last(s.authors[0])} & ${last(s.authors[1])}`;
  return `${last(s.authors[0])} et al.`;
}

export function apa(s: Source): string {
  const authors = s.authors.length > 3 ? `${s.authors.slice(0, 3).join(', ')}, et al.` : s.authors.join(', ') || 'Anonymous';
  const year = s.year ?? 'n.d.';
  const venue = s.venue ? ` ${s.venue}.` : '';
  return `${authors} (${year}). ${s.title}.${venue} ${s.url}`;
}

export function bibtex(s: Source, n: number): string {
  const key = `${(s.authors[0]?.split(/\s+/).pop() ?? 'anon').replace(/[^A-Za-z]/g, '')}${s.year ?? ''}_${n}`;
  const esc = (v: string): string => v.replace(/[{}]/g, '');
  const fields = [
    `  title = {${esc(s.title)}}`,
    s.authors.length ? `  author = {${esc(s.authors.join(' and '))}}` : '',
    s.year ? `  year = {${s.year}}` : '',
    s.venue ? `  journal = {${esc(s.venue)}}` : '',
    s.doi ? `  doi = {${s.doi}}` : '',
    `  url = {${s.url}}`,
  ].filter(Boolean);
  return `@article{${key},\n${fields.join(',\n')}\n}`;
}

/** Markdown export: only supported sentences become prose; everything else is listed as an open question. */
export function toMarkdown(question: string, sentences: DraftSentence[], sources: Source[]): string {
  const prose = sentences
    .filter((s) => s.check.verdict === 'supported')
    .map((s) => `${s.text.replace(/\s*$/, '')} [${s.cites.join(', ')}]`)
    .join(' ');
  const open = sentences.filter((s) => s.question).map((s) => `- ${s.question}`);
  const used = new Set(sentences.flatMap((s) => (s.check.verdict === 'supported' ? s.cites : [])));
  const refs = sources.map((s, i) => ({ s, n: i + 1 })).filter((x) => used.has(x.n)).map((x) => `[${x.n}] ${apa(x.s)}`);
  return [
    `## ${question}`,
    '',
    prose || '_No sentence could be grounded in the retrieved sources._',
    '',
    open.length ? '### Open questions (no supporting source found)\n' + open.join('\n') + '\n' : '',
    '### References',
    refs.join('\n') || '_None_',
    '',
    '_Drafted with Citebound: every sentence above was checked against the cited abstract._',
  ].join('\n');
}
