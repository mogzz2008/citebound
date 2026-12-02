# Devpost submission draft — Citebound (Zyrelyx Global AI Hackathon)

> DRAFT ONLY. Not submitted. Mohammad submits from his own Devpost account (hoquemohammad2008) after reviewing.

- **Project name:** Citebound
- **Tagline (≤200 chars):** A writing agent that drafts only from retrieved, cited sources and turns every claim it can't ground into a question.
- **Live demo:** https://mogzz2008.github.io/citebound/
- **Repo (public, MIT):** https://github.com/mogzz2008/citebound
- **Video:** _(YouTube/Vimeo link, public or unlisted, after Mohammad uploads `/workspace/citebound-demo/citebound-demo-1080p.mp4`)_
- **Built with:** typescript, vite, openalex, crossref, europe-pmc, pubmed, pollinations, openai-compatible-api, vitest, playwright, github-pages, github-actions

## Inspiration

AI writing tools invent citations, or attach real papers to sentences those papers never support. For a student writing a literature review, checking that by hand is the slowest part of the job. We wanted an agent where provenance is the product: if it can't point at the sentence in the source, it doesn't get to say it.

## What it does

- **Ask** a research question. Citebound plans a search, calls OpenAlex, Crossref and Europe PMC (PubMed) in parallel, ranks every abstract sentence, and drafts a short answer with inline citations.
- **Check a draft:** paste a paragraph and every sentence is graded *supported*, *partly supported*, *contradicted by a source* or *no source found*. Failures are struck out and become open questions.
- **Inspect:** hover a citation and a line wires it to the paper; click a sentence to see the matching abstract sentence with the shared words highlighted, clause by clause.
- **Disagreement** between sources is shown side by side instead of silently resolved.
- **Refusal:** if nothing retrieved addresses the question, it writes nothing and says what it searched.
- **Export** Markdown (only checked sentences, open questions listed separately, references) and BibTeX.

## How we built it

A typed, modular pipeline that runs entirely in the browser:

1. **Plan:** key terms and query; PubMed is added only for biomedical questions.
2. **Retrieve:** three tool adapters with a shared `fetchJson` (per-attempt timeout, exponential back-off with jitter, `Retry-After`, cancellation). Tools fail independently and return typed errors (`rate_limited`, `timeout`, `network`, `http`, `bad_response`), so one slow source degrades the run instead of sinking it. Responses are cached for an hour.
3. **Rank:** DOI/title de-duplication, then sentence-level BM25 weighted by query coverage, preferring findings over statements of aims.
4. **Compose:** a model (keyless community endpoint, or your own OpenAI-compatible key) gets only numbered evidence and must return strict JSON `{sentences:[{text, cites}]}`. If it fails or returns junk, Citebound falls back to quoting evidence verbatim.
5. **Check:** the citation-alignment checker splits each sentence into clauses. Every clause needs one retrieved sentence that covers at least 60% of its content terms, repeats every number it states, and points the same direction (scoped negation). It re-cites a clause to the source that actually carries it, and says so.
6. **Conflicts:** opposite-direction findings across sources are paired.

Quality bar: ESLint with 0 warnings, strict TypeScript, 81 unit tests, and 30 headless-Chrome Playwright E2E tests (desktop and mobile) that route every API to recorded real responses and fail on any console error. CI runs all of it before every GitHub Pages deploy.

## Challenges we ran into

- Models paraphrase and merge findings, which a strict checker rejects. Clause-level checking and an evidence-only prompt that asks for one finding per sentence fixed most of it, without loosening the rule.
- Negation: "deficits are not caused solely by X" isn't a null result, while "did not impair" is. Negation is scoped to the three words before each effect word.
- Abstract formats differ: OpenAlex ships inverted indexes, Crossref ships JATS XML, Europe PMC ships labelled sections.

## Accomplishments that we're proud of

The refusal loop works on real inputs: in the demo, a pasted claim that sleep loss *improves* memory by 40% is caught twice (the source points the opposite way, and no source states 40%), and an unsourced claim about coffee becomes a question.

## What we learned

Grounding is more useful as a hard gate than as a confidence score. Users trust a short, fully cited paragraph plus honest open questions more than a long, fluent one.

## What's next

- Full-text retrieval for open-access papers (Unpaywall / PMC OA) so checks aren't limited to abstracts.
- An optional on-device NLI model as a second checker for paraphrases.
- A browser extension that checks the paragraph you're writing in Google Docs.

## Third-party components and disclosure

Data from OpenAlex (CC0), the Crossref REST API and the Europe PMC REST API. Drafting via the Pollinations OpenAI-compatible endpoint or the user's own key. Fonts: Fraunces and Inter (OFL, Fontsource). Tooling: Vite, TypeScript, Vitest, Playwright, ESLint. All application code was written during the Dec 1–7 sprint window. Development was AI-assisted. Narration is Mohammad's own voice (a voice model trained on his recording, with his consent).
