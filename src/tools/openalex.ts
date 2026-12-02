import type { Source } from '../core/types';
import { normalizeSpace } from '../core/text';

export const OPENALEX = 'https://api.openalex.org/works';

export function openAlexUrl(query: string, perPage = 12): string {
  const p = new URLSearchParams({
    search: query,
    'per-page': String(perPage),
    filter: 'has_abstract:true',
    select: 'id,doi,display_name,publication_year,authorships,abstract_inverted_index,primary_location,cited_by_count',
  });
  return `${OPENALEX}?${p.toString()}`;
}

/** OpenAlex ships abstracts as an inverted index {word: [positions]}; rebuild the text. */
export function rebuildAbstract(inv: unknown): string {
  if (!inv || typeof inv !== 'object') return '';
  const slots: string[] = [];
  for (const [word, positions] of Object.entries(inv as Record<string, unknown>)) {
    if (!Array.isArray(positions)) continue;
    for (const p of positions) if (typeof p === 'number' && p >= 0 && p < 20000) slots[p] = word;
  }
  return normalizeSpace(slots.filter((w) => w !== undefined).join(' '));
}

interface OaWork {
  id?: string;
  doi?: string | null;
  display_name?: string | null;
  publication_year?: number | null;
  authorships?: { author?: { display_name?: string } }[];
  abstract_inverted_index?: unknown;
  primary_location?: { landing_page_url?: string | null; source?: { display_name?: string } | null } | null;
  cited_by_count?: number;
}

export function parseOpenAlex(json: unknown): Source[] {
  const results = (json as { results?: unknown })?.results;
  if (!Array.isArray(results)) throw new Error('OpenAlex: missing results[]');
  const out: Source[] = [];
  for (const w of results as OaWork[]) {
    const title = normalizeSpace(w.display_name ?? '');
    if (!title || !w.id) continue;
    const doi = w.doi ? w.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').toLowerCase() : null;
    out.push({
      key: doi ?? `openalex:${w.id}`,
      origin: 'openalex',
      seenIn: ['openalex'],
      title,
      authors: (w.authorships ?? []).map((a) => a.author?.display_name ?? '').filter(Boolean),
      year: typeof w.publication_year === 'number' ? w.publication_year : null,
      venue: w.primary_location?.source?.display_name ?? '',
      doi,
      url: doi ? `https://doi.org/${doi}` : (w.primary_location?.landing_page_url ?? w.id),
      abstract: rebuildAbstract(w.abstract_inverted_index),
      citedBy: w.cited_by_count ?? 0,
    });
  }
  return out;
}
