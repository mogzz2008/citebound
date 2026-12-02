import type { Source } from '../core/types';
import { normalizeSpace, stripMarkup } from '../core/text';

export const EUROPEPMC = 'https://www.ebi.ac.uk/europepmc/webservices/rest/search';

/** Europe PMC mirrors PubMed (SRC:MED) with abstracts in one CORS-friendly call. */
export function europePmcUrl(query: string, pageSize = 12): string {
  const p = new URLSearchParams({
    query: `(${query}) AND SRC:MED AND HAS_ABSTRACT:Y`,
    resultType: 'core',
    format: 'json',
    pageSize: String(pageSize),
  });
  return `${EUROPEPMC}?${p.toString()}`;
}

interface EpItem {
  id?: string;
  pmid?: string;
  doi?: string;
  title?: string;
  authorString?: string;
  pubYear?: string;
  abstractText?: string;
  journalInfo?: { journal?: { title?: string } };
  citedByCount?: number;
}

export function parseEuropePmc(json: unknown): Source[] {
  const items = (json as { resultList?: { result?: unknown } })?.resultList?.result;
  if (!Array.isArray(items)) throw new Error('Europe PMC: missing resultList.result[]');
  const out: Source[] = [];
  for (const it of items as EpItem[]) {
    const title = normalizeSpace(stripMarkup(it.title ?? '')).replace(/\.$/, '');
    if (!title || !(it.pmid || it.id)) continue;
    const doi = it.doi ? it.doi.toLowerCase() : null;
    const pmid = it.pmid ?? it.id ?? '';
    const year = Number(it.pubYear);
    out.push({
      key: doi ?? `pmid:${pmid}`,
      origin: 'europepmc',
      seenIn: ['europepmc'],
      title,
      authors: (it.authorString ?? '').replace(/\.$/, '').split(/,\s*/).filter(Boolean),
      year: Number.isFinite(year) && year > 0 ? year : null,
      venue: it.journalInfo?.journal?.title ?? '',
      doi,
      url: doi ? `https://doi.org/${doi}` : `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
      abstract: stripMarkup(it.abstractText ?? ''),
      citedBy: it.citedByCount ?? 0,
    });
  }
  return out;
}
