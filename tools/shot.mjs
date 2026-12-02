// Dev helper: screenshots of the app at 1920x1080 against the live APIs; prints console errors.
import { chromium } from '@playwright/test';
const base = process.argv[2] ?? 'http://localhost:5179/';
const out = process.argv[3] ?? '/tmp/cbshots';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
await page.goto(base);
await page.waitForTimeout(1800);
await page.screenshot({ path: `${out}/1-hero.png`, timeout: 120000 });
await page.click('.sample[data-q^="Does sleep"]');
await page.waitForSelector('li[data-step=done]', { timeout: 60000 });
await page.waitForTimeout(3500);
await page.screenshot({ path: `${out}/2-result.png` });
const cite = page.locator('.prose .cite').first();
if (await cite.count()) { await cite.hover(); await page.waitForTimeout(900); await page.screenshot({ path: `${out}/3-hover.png` }); }
const sent = page.locator('.prose .sent').first();
if (await sent.count()) { await sent.click(); await page.waitForTimeout(800); await page.screenshot({ path: `${out}/4-inspect.png`, fullPage: true }); }
await page.click('#tab-check');
await page.click('#draft-sample');
await page.click('#check-go');
await page.waitForSelector('li[data-step=done]', { timeout: 60000 });
await page.waitForTimeout(3500);
await page.screenshot({ path: `${out}/5-check.png`, fullPage: true });
await page.click('#tab-ask');
await page.click('.sample.ghost');
await page.waitForSelector('li[data-step=done]', { timeout: 60000 });
await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/6-refuse.png` });
console.log(JSON.stringify(errors, null, 1));
await browser.close();
