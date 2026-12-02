import { test as base, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const fx = (n: string): string => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), 'utf8');

export interface Routes {
  set?: 'sleep' | 'purple';
  model?: string | null;
  fail?: ('openalex' | 'crossref' | 'europepmc' | 'model')[];
  status?: number;
}

/** URLs a test deliberately failed: the browser's own "Failed to load resource" line for these is expected. */
const intentional = new WeakMap<Page, Set<string>>();

/** Route every external API to recorded fixtures so E2E runs are deterministic and offline. */
export async function routeApis(page: Page, r: Routes = {}): Promise<void> {
  const set = r.set ?? 'sleep';
  const fail = new Set(r.fail ?? []);
  const body = (b: string, status = 200) => ({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: b });
  const failed = new Set<string>();
  intentional.set(page, failed);
  const err = (url: string) => {
    failed.add(url);
    return body('{}', r.status ?? 503);
  };
  await page.route('https://api.openalex.org/**', (route) => route.fulfill(fail.has('openalex') ? err(route.request().url()) : body(fx(`openalex-${set}.json`))));
  await page.route('https://api.crossref.org/**', (route) => route.fulfill(fail.has('crossref') ? err(route.request().url()) : body(fx(`crossref-${set}.json`))));
  await page.route('https://www.ebi.ac.uk/**', (route) =>
    route.fulfill(fail.has('europepmc') ? err(route.request().url()) : set === 'sleep' ? body(fx('epmc-sleep.json')) : body('{"resultList":{"result":[]}}')));
  await page.route('https://text.pollinations.ai/**', (route) =>
    route.fulfill(fail.has('model') || r.model === null ? err(route.request().url()) : body(fx(r.model ?? 'model-sleep.json'))));
}

/** Every test fails if the page logs a console error/warning or throws. */
export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (m) => {
        if (m.type() !== 'error' && m.type() !== 'warning') return;
        const deliberate = m.text().startsWith('Failed to load resource') && intentional.get(page)?.has(m.location().url);
        if (!deliberate) errors.push(`${m.type()}: ${m.text()}`);
      });
      page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
      await use(errors);
      expect(errors, 'console errors').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
