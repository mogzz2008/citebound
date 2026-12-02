/** Shared domain types. Every tool returns a ToolResult so failures are data, not exceptions. */

export type SourceOrigin = 'openalex' | 'crossref' | 'europepmc';

export interface Source {
  /** Stable key: lowercase DOI when present, else origin:id. */
  key: string;
  origin: SourceOrigin;
  /** Origins that returned this work (after de-duplication). */
  seenIn: SourceOrigin[];
  title: string;
  authors: string[];
  year: number | null;
  venue: string;
  doi: string | null;
  url: string;
  abstract: string;
  citedBy: number;
}

export type ToolErrorKind = 'rate_limited' | 'timeout' | 'network' | 'http' | 'bad_response' | 'aborted';

export interface ToolError {
  kind: ToolErrorKind;
  message: string;
  status?: number;
}

export type ToolResult<T> =
  | { ok: true; data: T; ms: number; attempts: number }
  | { ok: false; error: ToolError; ms: number; attempts: number };

export interface Evidence {
  /** Index into the numbered source list (1-based, as shown to the reader). */
  ref: number;
  sourceKey: string;
  sentence: string;
  score: number;
}

export type Verdict = 'supported' | 'weak' | 'contradicted' | 'unsupported';

export interface ClausePart {
  text: string;
  verdict: Verdict;
  coverage: number;
  evidence: Evidence | null;
}

export interface Check {
  verdict: Verdict;
  /** 0..1 share of the claim's content words found in the best evidence sentence. */
  coverage: number;
  /** The evidence the verdict rests on (null when nothing matched). */
  evidence: Evidence | null;
  /** Human-readable reasons, e.g. "number 40% not in source". */
  reasons: string[];
  /** Clause-level results; a sentence is only as strong as its weakest clause. */
  parts: ClausePart[];
  /** Sources that actually carry the supported clauses. */
  cites: number[];
}

export interface DraftSentence {
  text: string;
  cites: number[];
  check: Check;
  /** When the claim fails, the question Citebound asks instead. */
  question: string | null;
  author: 'model' | 'extractive' | 'user';
}

export interface Conflict {
  a: Evidence;
  b: Evidence;
  topic: string[];
}

export interface Plan {
  question: string;
  terms: string[];
  query: string;
  biomedical: boolean;
  tools: SourceOrigin[];
}

export type StepId = 'plan' | 'retrieve' | 'rank' | 'evidence' | 'compose' | 'check' | 'conflicts' | 'done';

export interface TraceEvent {
  step: StepId;
  status: 'start' | 'ok' | 'warn' | 'fail';
  label: string;
  detail?: string;
  at: number;
}

export type RunOutcome = 'answered' | 'refused' | 'partial' | 'failed';

export interface RunResult {
  plan: Plan;
  outcome: RunOutcome;
  sources: Source[];
  evidence: Evidence[];
  sentences: DraftSentence[];
  conflicts: Conflict[];
  gaps: string[];
  toolStatus: Record<SourceOrigin, ToolResult<number> | null>;
  composer: 'model' | 'extractive' | 'none';
  refusal: string | null;
  ms: number;
}
