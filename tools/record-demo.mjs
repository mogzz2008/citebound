// Records the demo walkthrough of the LIVE site at 1920x1080 with CDP screencast frames.
// Scene lengths follow the narration takes in DEMO/voice/NN.wav. Output: DEMO/rec/frames + frames.ffconcat + scenes.json
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';

const DEMO = process.env.DEMO ?? '/workspace/citebound-demo';
const URL0 = process.env.SITE ?? 'https://mogzz2008.github.io/citebound/';
const OUT = `/tmp/citebound-rec`;
rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/frames`, { recursive: true });
const dur = (id) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', `${DEMO}/voice/${id}.wav`]).toString());

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--disable-dev-shm-usage', '--force-color-profile=srgb'] });
const DSF = Number(process.env.DSF ?? 1.5);
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: DSF });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

const CURSOR = `(() => { if (document.getElementById('demo-cursor')) return; const c = document.createElement('div'); c.id = 'demo-cursor';
  c.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24"><path d="M4 2l15 9-7 1.5L8.5 20z" fill="#fff" stroke="#0b0d12" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  Object.assign(c.style, { position: 'fixed', left: '0', top: '0', zIndex: 99999, pointerEvents: 'none', transform: 'translate(960px,700px)', transition: 'transform 60ms linear', filter: 'drop-shadow(0 2px 6px rgba(0,0,0,.6))' });
  document.documentElement.append(c);
  const ring = document.createElement('style'); ring.textContent = '.demo-click{position:fixed;width:36px;height:36px;margin:-18px 0 0 -18px;border-radius:50%;border:2px solid #f4c56a;pointer-events:none;z-index:99998;animation:dc .5s ease-out forwards}@keyframes dc{from{transform:scale(.3);opacity:1}to{transform:scale(1.4);opacity:0}}';
  document.head.append(ring);
  addEventListener('mousemove', (e) => { c.style.transform = 'translate(' + (e.clientX - 4) + 'px,' + (e.clientY - 2) + 'px)'; }, true);
  addEventListener('mousedown', (e) => { const r = document.createElement('div'); r.className = 'demo-click'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; document.documentElement.append(r); setTimeout(() => r.remove(), 600); }, true);
})()`;
await page.addInitScript(CURSOR);

let mouse = { x: 960, y: 700 };
const moveTo = async (x, y, ms = 700) => {
  const steps = Math.max(8, Math.round(ms / 16));
  const from = { ...mouse };
  for (let i = 1; i <= steps; i++) {
    const t = i / steps; const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    await page.mouse.move(from.x + (x - from.x) * e, from.y + (y - from.y) * e);
    await page.waitForTimeout(ms / steps);
  }
  mouse = { x, y };
};
const center = async (loc) => { const b = await loc.boundingBox(); return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null; };
const moveToLoc = async (loc, ms = 700, dx = 0, dy = 0) => { const c = await center(loc); if (c) await moveTo(c.x + dx, c.y + dy, ms); };
const clickLoc = async (loc, ms = 700, dx = 0, dy = 0) => { await moveToLoc(loc, ms, dx, dy); await page.waitForTimeout(120); await page.mouse.down(); await page.waitForTimeout(70); await page.mouse.up(); };
const smoothScroll = async (y) => { await page.evaluate((top) => window.scrollTo({ top, behavior: 'smooth' }), y); await page.waitForTimeout(900); };

// screencast
const cdp = await ctx.newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', async (f) => {
  const n = frames.length;
  writeFileSync(`${OUT}/frames/${String(n).padStart(6, '0')}.jpg`, Buffer.from(f.data, 'base64'));
  frames.push(f.metadata.timestamp);
  cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => undefined);
});

const scenes = [];
// Camera keyframes for the compose step (CSS px in the 1920x1080 viewport; z = zoom).
const camera = [];
const cam = async (target, z = 1) => {
  let c = { x: 960, y: 540 };
  if (target && typeof target.boundingBox === 'function') { const b = await target.boundingBox(); if (b) c = { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }
  else if (target) c = target;
  camera.push({ t: now(), x: c.x, y: c.y, z });
};
let t0 = 0;
const now = () => Date.now() / 1000 - t0;
async function scene(id, fn, pad = 0.35) {
  const start = now();
  scenes.push({ id, start });
  await fn();
  const need = dur(id) + pad;
  const left = need - (now() - start);
  if (left > 0) await page.waitForTimeout(left * 1000);
  console.log(`scene ${id} ${start.toFixed(2)}s len ${(now() - start).toFixed(2)} (voice ${dur(id).toFixed(2)})`);
}

// Warm the per-tab cache for the check-a-draft and refusal runs only (the Ask run in scene 03 stays fully live).
await page.goto(URL0);
await page.click('#tab-check');
await page.click('#draft-sample');
await page.click('#check-go');
await page.waitForSelector('li[data-step=done]', { timeout: 150000 });
await page.click('#tab-ask');
await page.click('.sample.ghost');
await page.waitForSelector('li[data-step=done]', { timeout: 150000 });
await page.goto(URL0);
await page.mouse.move(960, 700);
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: Math.round(1920 * DSF), maxHeight: Math.round(1080 * DSF), everyNthFrame: 1 });
t0 = Date.now() / 1000;
const W = (ms) => page.waitForTimeout(ms);

await scene('01', async () => { await cam(null, 1); await W(900); await cam({ x: 960, y: 330 }, 1.12); await moveToLoc(page.locator('#q'), 1600, -200, 0); });
await scene('02', async () => {
  await cam(page.locator('.samples'), 1.3);
  await W(600);
  for (const b of await page.locator('.sample').all()) { await moveToLoc(b, 650); await W(500); }
  await moveToLoc(page.locator('#q'), 900, -250, 0);
});
await scene('03', async () => {
  await cam(page.locator('#ask-form'), 1.4);
  await clickLoc(page.locator('#q'), 300, -250, 0);
  await page.keyboard.type('Does sleep deprivation impair working memory?', { delay: 45 });
  await W(300);
  await clickLoc(page.locator('#ask-go'), 700);
  await W(500);
  await cam(page.locator('.trace'), 1.35);
  await moveTo(330, 520, 900);
  await page.waitForSelector('li[data-step=done]', { timeout: 150000 });
}, 0.3);
await scene('04', async () => { await cam(null, 1); await W(1400); await cam(page.locator('.draft'), 1.25); await moveToLoc(page.locator('.prose'), 1200, 0, -40); });
await scene('05', async () => {
  const s = page.locator('.prose .sent.v-supported').first();
  await clickLoc(s, 900, -120, 0);
  await W(500);
  await cam(page.locator('#inspector'), 1.45);
  await W(700);
  await moveToLoc(page.locator('#inspector'), 1200);
});
await scene('06', async () => {
  await cam({ x: 1150, y: 420 }, 1.12);
  const cites = page.locator('.prose .cite');
  const n = Math.min(3, await cites.count());
  for (let i = 0; i < n; i++) { await moveToLoc(cites.nth(i), 650); await W(1050); }
  const s2 = page.locator('.prose .sent').nth(1);
  if (await s2.count()) await clickLoc(s2, 800, -100, 0);
  await W(800);
});
await scene('07', async () => {
  const c = page.locator('.conflicts');
  if (await c.count()) { const b = await c.boundingBox(); if (b) await smoothScroll(Math.max(0, (await page.evaluate(() => scrollY)) + b.y - 300)); await cam(c, 1.4); await moveToLoc(c, 1000); }
  else { await moveToLoc(page.locator('#sources'), 1000); }
});
await scene('08', async () => {
  await cam(null, 1);
  await smoothScroll(0);
  await clickLoc(page.locator('#tab-check'), 600);
  await W(200);
  await clickLoc(page.locator('#draft-sample'), 600);
  await cam(page.locator('#check-form'), 1.35);
  await W(700);
  await clickLoc(page.locator('#check-go'), 600);
  await page.waitForSelector('li[data-step=done]', { timeout: 150000 });
  await W(400);
  await cam(page.locator('.draft-head'), 1.3);
  await moveToLoc(page.locator('.prose .sent').first(), 900, -80, 0);
}, 0.3);
await scene('09', async () => {
  await moveToLoc(page.locator('.prose .sent').nth(1), 900, -60, 0);
  await W(1400);
  await cam(page.locator('.prose'), 1.4);
  await clickLoc(page.locator('.prose .sent').nth(1), 300, -60, 0);
  await W(600);
  await cam(page.locator('#inspector'), 1.4);
  await W(2000);
  await moveToLoc(page.locator('.prose .sent').nth(2), 900, -40, 0);
  await W(1600);
  await cam(page.locator('.questions'), 1.35);
  await moveToLoc(page.locator('.questions'), 1000);
});
await scene('10', async () => {
  await cam(null, 1);
  await smoothScroll(0);
  await clickLoc(page.locator('#tab-ask'), 600);
  await W(200);
  await clickLoc(page.locator('.sample.ghost'), 600);
  await page.waitForSelector('li[data-step=done]', { timeout: 150000 });
  await cam(page.locator('.refusal'), 1.45);
  await moveToLoc(page.locator('.refusal'), 700);
  await W(1200);
}, 0.3);
await scene('11', async () => {
  await clickLoc(page.locator('#model-btn'), 900);
  await W(300);
  await cam(page.locator('#model-pop'), 1.5);
  await W(2000);
  await page.keyboard.press('Escape');
  await cam(null, 1);
  const how = await page.locator('#how').boundingBox();
  if (how) await smoothScroll((await page.evaluate(() => scrollY)) + how.y - 160);
  await cam(page.locator('.how'), 1.15);
  await W(500);
  for (const li of (await page.locator('.flow li').all()).slice(0, 6)) { await moveToLoc(li, 350); await W(150); }
});
await scene('12', async () => {
  await cam(null, 1);
  await page.goto(URL0);
  await page.mouse.move(960, 900); mouse = { x: 960, y: 900 };
  await W(600);
  await cam({ x: 960, y: 300 }, 1.15);
  await W(600);
}, 1.5);

const end = now();
await cdp.send('Page.stopScreencast');
await W(500);
await browser.close();
// ffconcat with real frame durations
const base = frames[0];
let txt = 'ffconcat version 1.0\n';
for (let i = 0; i < frames.length; i++) {
  const next = i + 1 < frames.length ? frames[i + 1] - base : end;
  const d = Math.max(0.001, next - (frames[i] - base));
  txt += `file 'frames/${String(i).padStart(6, '0')}.jpg'\nduration ${d.toFixed(4)}\n`;
}
txt += `file 'frames/${String(frames.length - 1).padStart(6, '0')}.jpg'\n`;
writeFileSync(`${OUT}/frames.ffconcat`, txt);
const offset = frames[0] - (t0); // screencast clock vs wall clock (both epoch seconds)
writeFileSync(`${OUT}/scenes.json`, JSON.stringify({ scenes, camera, dsf: DSF, end, frames: frames.length, firstFrameOffset: offset, errors }, null, 1));
console.log(`frames ${frames.length}, length ${end.toFixed(1)} s, console errors ${errors.length}`);
