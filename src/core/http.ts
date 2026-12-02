import type { ToolError, ToolResult } from './types';

export interface FetchOptions {
  timeoutMs?: number;
  retries?: number;
  baseDelayMs?: number;
  signal?: AbortSignal;
  init?: RequestInit;
  /** Injected for tests. */
  fetchImpl?: typeof fetch;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export const defaultSleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true },
    );
  });

/** Seconds or HTTP-date → milliseconds, capped so a hostile header cannot stall the run. */
export function retryAfterMs(header: string | null, cap = 8000): number | null {
  if (!header) return null;
  const secs = Number(header);
  if (Number.isFinite(secs)) return Math.min(cap, Math.max(0, secs * 1000));
  const at = Date.parse(header);
  if (Number.isFinite(at)) return Math.min(cap, Math.max(0, at - Date.now()));
  return null;
}

function isRetryable(status: number): boolean {
  return status === 429 || status === 408 || (status >= 500 && status <= 599);
}

/**
 * GET/POST JSON with a per-attempt timeout, exponential backoff with jitter, Retry-After support,
 * and caller cancellation. Never throws: failures come back as a typed ToolError.
 */
export async function fetchJson<T = unknown>(url: string, opts: FetchOptions = {}): Promise<ToolResult<T>> {
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const sleep = opts.sleep ?? defaultSleep;
  const retries = opts.retries ?? 2;
  const base = opts.baseDelayMs ?? 400;
  const timeoutMs = opts.timeoutMs ?? 12000;
  const started = Date.now();
  let lastError: ToolError = { kind: 'network', message: 'not attempted' };
  let attempt: number;

  for (attempt = 1; attempt <= retries + 1; attempt++) {
    if (opts.signal?.aborted) {
      return { ok: false, error: { kind: 'aborted', message: 'Cancelled' }, ms: Date.now() - started, attempts: attempt - 1 };
    }
    const ctrl = new AbortController();
    const onAbort = (): void => ctrl.abort();
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, timeoutMs);
    let wait = base * 2 ** (attempt - 1) * (0.75 + Math.random() * 0.5);
    try {
      const res = await fetchImpl(url, { ...opts.init, signal: ctrl.signal });
      if (res.ok) {
        try {
          const data = (await res.json()) as T;
          return { ok: true, data, ms: Date.now() - started, attempts: attempt };
        } catch {
          return { ok: false, error: { kind: 'bad_response', message: 'Response was not valid JSON' }, ms: Date.now() - started, attempts: attempt };
        }
      }
      lastError = res.status === 429
        ? { kind: 'rate_limited', message: 'Rate limited by the source', status: 429 }
        : { kind: 'http', message: `HTTP ${res.status}`, status: res.status };
      if (!isRetryable(res.status)) break;
      const ra = retryAfterMs(res.headers.get('Retry-After'));
      if (ra !== null) wait = ra;
    } catch (err) {
      if (opts.signal?.aborted) {
        return { ok: false, error: { kind: 'aborted', message: 'Cancelled' }, ms: Date.now() - started, attempts: attempt };
      }
      lastError = timedOut
        ? { kind: 'timeout', message: `No answer within ${Math.round(timeoutMs / 1000)} s` }
        : { kind: 'network', message: err instanceof Error ? err.message : 'Network error' };
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onAbort);
    }
    if (attempt <= retries) {
      try {
        await sleep(wait, opts.signal);
      } catch {
        return { ok: false, error: { kind: 'aborted', message: 'Cancelled' }, ms: Date.now() - started, attempts: attempt };
      }
    }
  }
  return { ok: false, error: lastError, ms: Date.now() - started, attempts: Math.min(attempt, retries + 1) };
}
