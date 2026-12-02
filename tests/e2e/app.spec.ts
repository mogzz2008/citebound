import { expect, routeApis, test } from './fixtures';

test.describe('Ask', () => {
  test('drafts a cited answer from a model and every sentence is checked', async ({ page }) => {
    await routeApis(page);
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Write only what you can cite.');
    await page.getByLabel('Your research question').fill('Does sleep deprivation impair working memory?');
    await page.getByRole('button', { name: 'Draft with sources' }).click();
    await expect(page.locator('#trace li[data-step=done]')).toHaveAttribute('data-status', 'ok');
    await expect(page.locator('#draft-kicker')).toContainText('model-written, source-checked');
    const sentences = page.locator('.prose .sent');
    await expect(sentences).toHaveCount(4);
    await expect(page.locator('.prose .sent.v-supported')).not.toHaveCount(0);
    await expect(page.locator('#sources .src')).toHaveCount(8);
    await expect(page.locator('#tools .tool.ok')).toHaveCount(3);
    await expect(page).toHaveURL(/\?q=Does%20sleep/);
  });

  test('hovering a citation lights up its source; clicking a sentence shows the matching evidence', async ({ page, isMobile }) => {
    await routeApis(page);
    await page.goto('./?q=Does%20sleep%20deprivation%20impair%20working%20memory%3F');
    const cite = page.locator('.prose .cite').first();
    await expect(cite).toBeVisible();
    const ref = await cite.getAttribute('data-ref');
    await cite.hover();
    await expect(page.locator(`#src-${ref}`)).toHaveClass(/\bon\b/);
    if (!isMobile) await expect(page.locator('#workspace')).toHaveClass(/wired/);
    await page.locator('.prose .sent').first().click({ position: { x: 5, y: 5 } });
    const insp = page.locator('#inspector');
    await expect(insp).toBeVisible();
    await expect(insp.locator('.verdict')).toContainText('Supported');
    await expect(insp.locator('mark').first()).toBeVisible();
  });

  test('model overreach becomes open questions', async ({ page }) => {
    await routeApis(page, { model: 'model-overreach.json' });
    await page.goto('./');
    await page.getByLabel('Your research question').fill('Does sleep deprivation impair working memory?');
    await page.keyboard.press('Enter');
    await expect(page.locator('.questions li')).toHaveCount(2);
    await expect(page.locator('.questions')).toContainText('Is there a source showing that sleep deprivation improves working memory in 90% of adults?');
    await expect(page.locator('.prose .nocite')).toHaveCount(2);
  });

  test('falls back to quoting evidence when the model is down', async ({ page }) => {
    await routeApis(page, { fail: ['model'] });
    await page.goto('./');
    await page.getByRole('button', { name: 'Sleep loss & working memory' }).click();
    await expect(page.locator('#draft-kicker')).toContainText('quoted from evidence');
    await expect(page.locator('#trace li[data-step=compose]')).toHaveAttribute('data-status', 'warn');
    await expect(page.locator('#trace li[data-step=compose] .step-detail')).toContainText('HTTP 503');
    await expect(page.locator('.prose .sent.v-supported')).not.toHaveCount(0);
  });

  test('refuses a question nothing in the literature answers', async ({ page }) => {
    await routeApis(page, { set: 'purple' });
    await page.goto('./');
    await page.getByRole('button', { name: 'A claim nobody studied' }).click();
    await expect(page.locator('.refusal')).toContainText('I won’t write this.');
    await expect(page.locator('#draft-kicker')).toHaveText('Refused');
    await expect(page.locator('.prose')).toHaveCount(0);
    await expect(page.locator('#exports')).toBeHidden();
  });

  test('keeps going when one source is rate-limited', async ({ page }) => {
    await routeApis(page, { fail: ['crossref'], status: 429 });
    await page.goto('./?q=Does%20sleep%20deprivation%20impair%20working%20memory%3F');
    await expect(page.locator('#trace li[data-step=retrieve]')).toHaveAttribute('data-status', 'warn');
    await expect(page.locator('#tools .tool.bad')).toContainText('rate limited after 3 tries');
    await expect(page.locator('.prose .sent').first()).toBeVisible();
  });

  test('says so when no source can be reached', async ({ page }) => {
    await routeApis(page, { fail: ['openalex', 'crossref', 'europepmc'], status: 500 });
    await page.goto('./?q=Does%20sleep%20deprivation%20impair%20working%20memory%3F');
    await expect(page.locator('.refusal.failed')).toContainText('No sources reachable');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('copies a Markdown export with references', async ({ page, context, isMobile }) => {
    test.skip(isMobile, 'clipboard permissions are desktop-only in headless Chrome');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await routeApis(page);
    await page.goto('./?q=Does%20sleep%20deprivation%20impair%20working%20memory%3F');
    await page.getByRole('button', { name: 'Copy Markdown' }).click();
    await expect(page.locator('#toast')).toHaveText('Markdown copied');
    const md = await page.evaluate(() => navigator.clipboard.readText());
    expect(md).toContain('## Does sleep deprivation impair working memory?');
    expect(md).toContain('### References');
    await page.getByRole('button', { name: 'Copy BibTeX' }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^@article\{/);
  });
});

test.describe('Check a draft', () => {
  test('grades each sentence and turns the unsupported ones into questions', async ({ page }) => {
    await routeApis(page);
    await page.goto('./');
    await page.getByRole('tab', { name: 'Check a draft' }).click();
    await expect(page.getByRole('tab', { name: 'Check a draft' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('button', { name: 'Load a sample paragraph' }).click();
    await page.getByRole('button', { name: 'Check every sentence' }).click();
    const s = page.locator('.prose .sent');
    await expect(s).toHaveCount(3);
    await expect(s.nth(0)).toHaveAttribute('data-verdict', 'supported');
    await expect(s.nth(1)).toHaveAttribute('data-verdict', 'contradicted');
    await expect(s.nth(2)).toHaveAttribute('data-verdict', 'unsupported');
    await expect(page.locator('.questions li')).toHaveCount(2);
    await s.nth(1).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#inspector .reasons')).toContainText('40% not in the source');
  });

  test('an empty draft nudges instead of running', async ({ page }) => {
    await routeApis(page);
    await page.goto('./');
    await page.getByRole('tab', { name: 'Check a draft' }).click();
    await page.getByRole('button', { name: 'Check every sentence' }).click();
    await expect(page.locator('#draft')).toHaveClass(/shake/);
    await expect(page.locator('#workspace')).toBeHidden();
  });
});

test.describe('Settings and accessibility', () => {
  test('model popover switches to no-model mode and closes on Escape', async ({ page }) => {
    await routeApis(page);
    await page.goto('./');
    await page.getByRole('button', { name: /Community model/ }).click();
    const pop = page.getByRole('dialog', { name: 'Drafting model' });
    await expect(pop).toBeVisible();
    await pop.getByText('No model', { exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(pop).toBeHidden();
    await expect(page.locator('#model-btn')).toHaveAttribute('data-kind', 'off');
    await page.getByRole('button', { name: 'Spaced repetition' }).click();
    await expect(page.locator('#draft-kicker')).toContainText(/quoted from evidence|Refused/);
  });

  test('your-own-key mode reveals its fields and keeps them in the tab', async ({ page }) => {
    await routeApis(page);
    await page.goto('./');
    await page.locator('#model-btn').click();
    await page.getByText('Your own key', { exact: true }).click();
    await page.getByLabel('API key').fill('sk-test');
    await page.reload();
    await page.locator('#model-btn').click();
    await expect(page.getByLabel('API key')).toHaveValue('sk-test');
  });

  test('sound cues start muted and toggle', async ({ page }) => {
    await routeApis(page);
    await page.goto('./');
    const b = page.getByRole('button', { name: 'Sound cues (off)' });
    await expect(b).toHaveAttribute('aria-pressed', 'false');
    await b.click();
    await expect(page.getByRole('button', { name: 'Sound cues (on)' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('reduced motion still renders the full result', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await routeApis(page);
    await page.goto('./?q=Does%20sleep%20deprivation%20impair%20working%20memory%3F');
    await expect(page.locator('.prose .sent').first()).toBeVisible();
    await expect(page.locator('#src-count')).toHaveText('8');
  });

  test('no horizontal overflow', async ({ page }) => {
    await routeApis(page);
    await page.goto('./?q=Does%20sleep%20deprivation%20impair%20working%20memory%3F');
    await expect(page.locator('.prose .sent').first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
