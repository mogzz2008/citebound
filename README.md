# Citebound

**Write only what you can cite.** Citebound is a retrieval-first writing agent for students and researchers. It searches open scholarly indexes, drafts from the abstracts it finds, and checks every sentence against its source. If a claim can't be grounded, it isn't written. It becomes a question.

**Live:** https://mogzz2008.github.io/citebound/ · **Built for:** Zyrelyx Global AI Hackathon (Dec 1–7, 2026)

## Why

AI writing tools invent citations, or cite papers that never said what the sentence claims. Checking that by hand is the slowest part of a literature review. Citebound turns provenance into the product: the model proposes, a deterministic checker decides, and anything that fails is shown as an open question instead of a confident sentence.

## What it does

- **Ask:** type a research question. Citebound plans a search, calls OpenAlex, Crossref and Europe PMC (PubMed) in parallel, ranks every abstract sentence, and drafts 3 to 5 sentences with inline citations.
- **Check a draft:** paste your own paragraph. Each sentence is graded *supported*, *partly supported*, *contradicted by a source* or *no source found*, and the failures become questions.
- **Inspect:** hover a citation to wire it to its paper; click a sentence to see the matching abstract sentence with shared words highlighted, clause by clause.
- **Disagreement:** when two sources point in opposite directions, both are shown side by side.
- **Refusal:** if nothing retrieved addresses the question, Citebound says so and writes nothing.
- **Export:** Markdown (only checked sentences, open questions listed separately, APA-style references) and BibTeX.

## Architecture

```
question ─► plan ─► retrieve (parallel tools) ─► dedupe ─► rank (BM25 + findings>aims) ─► evidence
                                                                                       │
                     ┌──────────── compose: model JSON (or verbatim quotes) ◄──────────┘
                     ▼
               check every clause ─► supported → prose with [n]
                     │             └► weak / contradicted / unsupported → open question
                     ▼
               conflicts (opposite direction, ≥3 shared terms) ─► side-by-side
```

| Module | Role |
| --- | --- |
| `src/core/planner.ts` | Key terms, query, and which tools to call (PubMed only for biomedical questions). |
| `src/tools/*.ts` | Adapters for OpenAlex (inverted-index abstracts), Crossref (JATS stripped) and Europe PMC. Each returns typed `Source[]` and throws on the wrong shape. |
| `src/core/http.ts` | `fetchJson`: per-attempt timeout, exponential back-off with jitter, `Retry-After`, caller cancellation. Never throws: failures are typed `ToolError`s (`rate_limited`, `timeout`, `network`, `http`, `bad_response`, `aborted`). |
| `src/core/retrieve.ts` | Tool registry, TTL response cache (memory + sessionStorage) so re-runs don't spend rate limits, DOI/title de-duplication. |
| `src/core/evidence.ts`, `bm25.ts` | Sentence-level BM25 over every abstract, weighted by query coverage; findings are preferred over statements of aims. |
| `src/core/llm.ts` | Evidence-only prompt, OpenAI-compatible call, strict JSON parsing and validation of `{sentences:[{text,cites}]}`. |
| `src/core/checker.ts` | The citation-alignment checker: splits compound sentences into clauses; each clause needs one source sentence with ≥60% of its content terms, every number it states, and the same direction of effect (scoped negation). Re-cites a clause when the evidence is in a different source, and says so. |
| `src/core/conflicts.ts` | Finds opposite-direction findings across sources. |
| `src/core/agent.ts` | The orchestrator. Emits a trace event per step; one failing tool degrades the run (`partial`) instead of sinking it; model failure falls back to extractive quotes. |
| `src/ui/*` | Vanilla TypeScript UI. Text from APIs is only ever set as text (no HTML injection). |

### Failure paths (all covered by tests)

- One source rate-limited or down → run continues, the trace and tool badges show it.
- Every source down → explicit "no sources reachable" state with retry; nothing is written.
- Model down, rate-limited or returns non-JSON → falls back to verbatim evidence.
- Model overreaches (new numbers, opposite claims, unsupported additions) → those sentences become questions.
- Nothing relevant retrieved → refusal.
- Empty or unsearchable input → refusal without calling any tool.

### Drafting model

- **Community model (default):** the keyless Pollinations OpenAI-compatible endpoint. Your question and the evidence sentences are sent to it.
- **Your own key:** any OpenAI-compatible endpoint; the key is kept in `sessionStorage` for this tab only.
- **No model:** fully deterministic; quotes the strongest evidence verbatim.

Whatever drafts, the checker is the same code and has the last word.

### Scalability

Everything runs in the browser and is hosted as static files, so there is no server to scale and no per-user cost. Each visitor's requests count against the public APIs' per-IP limits, responses are cached for an hour, and the pipeline is linear in the number of retrieved sentences (BM25 over a few hundred sentences takes milliseconds).

## Run it

```bash
npm ci
npm run dev          # http://localhost:5173
npm run check        # lint (0 warnings) + typecheck + unit tests + build + headless Chrome E2E
```

E2E tests route every external API to recorded fixtures in `tests/fixtures/` (real responses captured on Dec 1, 2026; `model-overreach.json` is a hand-written test reply and is labelled as such) and fail on any console error or warning.

## Limitations

- The checker is lexical. It will reject a faithful paraphrase that uses different words, which is the safe direction to fail. It can't judge study quality.
- Abstracts only; full texts are not read.
- Polarity detection is rule-based and can miss subtle contrasts; conflicts are flagged for a human to read, not resolved.

## Credits

Data: [OpenAlex](https://openalex.org) (CC0), [Crossref](https://www.crossref.org) REST API, [Europe PMC](https://europepmc.org) REST API. Model endpoint: [Pollinations](https://pollinations.ai). Fonts: Fraunces and Inter via Fontsource (OFL). Tooling: Vite, TypeScript, Vitest, Playwright, ESLint. Development was AI-assisted.

MIT License.
