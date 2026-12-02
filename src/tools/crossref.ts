import type { Source } from '../core/types';
import { normalizeSpace, stripMarkup } from '../core/text';

export const CROSSREF = 'https://api.crossref.org/works';

export function crossrefUrl(query: string, rows = 12): string {
  const p = new URLSearchParams({
    query,
    rows: String(rows),
    filter: 'has-abstract:true',
    select: 'DOI,title,abstract,author,issued,container-title,is-referenced-by-count,URL',
  });
  return `${CROSSREF}?${p.toString()}`;
}

interface CrItem {
  DOI?: string;
  title?: string[];
  abstract?: string;
  author?: { given?: string; family?: string; name?: string }[];
  issued?: { 'date-parts'?: (number | null)[][] };
  'container-title'?: string[];
  'is-referenced-by-count'?: number;
  URL?: string;
}

export function parseCrossref(json: unknown): Source[] {
  const items = (json as { message?: { items?: unknown } })?.message?.items;
  if (!Array.isArray(items)) throw new Error('Crossref: missing message.items[]');
  const out: Source[] = [];
  for (const it of items as CrItem[]) {
    const title = normalizeSpace(stripMarkup(it.title?.[0] ?? ''));
    if (!title || !it.DOI) continue;
    const doi = it.DOI.toLowerCase();
    const year = it.issued?.['date-parts']?.[0]?.[0];
    out.push({
      key: doi,
      origin: 'crossref',
      seenIn: ['crossref'],
      title,
      authors: (it.author ?? []).map((a) => a.name ?? [a.given, a.family].filter(Boolean).join(' ')).filter(Boolean),
      year: typeof year === 'number' ? year : null,
      venue: it['container-title']?.[0] ?? '',
      doi,
      url: `https://doi.org/${doi}`,
      abstract: stripMarkup(it.abstract ?? ''),
      citedBy: it['is-referenced-by-count'] ?? 0,
    });
  }
  return out;
}
