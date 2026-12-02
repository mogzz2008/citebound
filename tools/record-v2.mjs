// Demo v2 recorder: records the LIVE site in crash-resilient segments (A..D), each in its own browser.
// UI viewport 1920x940 (a 140 px caption band is added in compose, so burned captions never cover the UI).
// Camera = real in-page zoom (CSS scale on <body>), so zoomed text is rendered crisp, not upscaled.
// Usage: node tools/record-v2.mjs A [B C D]   -> /workspace/citebound-demo/v2/rec/<SEG>/{frames,frames.ffconcat,seg.json}
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';

const V2 = '/workspace/citebound-demo/v2';
const URL0 = process.env.SITE ?? 'https://mogzz2008.github.io/citebound/';
const VW = 1920, VH = 940;
const LINES = Object.fromEntries(JSON.parse(readFileSync(`${V2}/lines.json`, 'utf8')).map((l) => [l.id, l.text]));
const dur = (id) => {
  const f = `${V2}/picks/${id}.wav`;
  if (existsSync(f)) return Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString());
  return LINES[id].split(/\s+/).length / 2.75; // estimate until the voice pick exists
};

const INIT = `(() => {
  const css = document.createElement('style');
  css.textContent = \`
    html{scrollbar-width:none;overflow-x:hidden} html::-webkit-scrollbar{display:none}
    body.demo-cam{transform-origin:0 0;transition:transform 1.15s cubic-bezier(.65,0,.35,1);will-change:transform}
    #demo-cursor{position:fixed;left:0;top:0;z-index:100001;pointer-events:none;opacity:0;transition:opacity .35s ease;filter:drop-shadow(0 2px 6px rgba(0,0,0,.6))}
    .demo-click{position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid #f4c56a;pointer-events:none;z-index:100000;animation:dc .55s ease-out forwards}
    @keyframes dc{from{transform:scale(.3);opacity:1}to{transform:scale(1.5);opacity:0}}
    #demo-spot{position:fixed;z-index:99990;pointer-events:none;border-radius:16px;border:3px solid #f4c56a;opacity:0;
      box-shadow:0 0 0 9999px rgba(5,7,12,.55),0 0 28px rgba(244,197,106,.55);transition:all .7s cubic-bezier(.65,0,.35,1)}
    .demo-ov{position:fixed;inset:0;z-index:99995;display:grid;place-items:center;pointer-events:none;opacity:0;transition:opacity .6s ease;
      font-family:'Fraunces',Georgia,serif;color:#f3efe6}
    .demo-ov.on{opacity:1}
    .demo-ov .bg{position:absolute;inset:0;background:rgba(6,8,13,.78);backdrop-filter:blur(14px)}
    .demo-ov .in{position:relative;text-align:center}
    .demo-ov h2{font-size:64px;margin:0 0 36px;font-weight:600;letter-spacing:-.01em}
    .demo-ov .row{font:600 46px/1.2 Inter,system-ui,sans-serif;margin:18px 0;opacity:0;transform:translateY(24px);transition:all .6s cubic-bezier(.2,.8,.2,1);color:#e9e4d8}
    .demo-ov .row.on{opacity:1;transform:none}
    .demo-ov .row s{text-decoration-color:#ff6b6b;text-decoration-thickness:5px}
    .demo-ov .row b{color:#ff8a7a}
    #demo-chips{position:fixed;right:40px;top:120px;z-index:99996;width:470px;padding:26px 30px;border-radius:20px;background:rgba(12,15,22,.94);
      border:1px solid rgba(244,197,106,.45);box-shadow:0 20px 60px rgba(0,0,0,.6);opacity:0;transform:translateX(40px);transition:all .6s cubic-bezier(.2,.8,.2,1);font:600 30px/1.3 Inter,system-ui,sans-serif;color:#f3efe6}
    #demo-chips.on{opacity:1;transform:none}
    #demo-chips h4{margin:0 0 14px;font:700 18px Inter,system-ui,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#f4c56a}
    #demo-chips p{margin:14px 0;opacity:.18;transition:opacity .45s ease,transform .45s ease;transform:translateX(10px)}
    #demo-chips p.on{opacity:1;transform:none}
    #demo-chips p i{display:inline-grid;place-items:center;width:38px;height:38px;border-radius:50%;background:#7ee0b8;color:#08110d;font-style:normal;margin-right:14px;font-size:24px}
    #demo-end{position:fixed;inset:0;z-index:99999;display:grid;place-items:center;background:radial-gradient(ellipse at 50% 40%,#1a2033 0%,#090b11 70%);opacity:0;transition:opacity .8s ease;pointer-events:none}
    #demo-end.on{opacity:1}
    #demo-end .e{opacity:0;transform:translateY(26px) scale(.98);transition:all .8s cubic-bezier(.2,.8,.2,1);text-align:center}
    #demo-end .e.on{opacity:1;transform:none}
    #demo-end img{width:150px;height:150px;filter:drop-shadow(0 10px 40px rgba(244,197,106,.45))}
    #demo-end h1{font:600 120px/1 'Fraunces',Georgia,serif;color:#f3efe6;margin:26px 0 10px;letter-spacing:-.02em}
    #demo-end .tag{font:500 44px 'Fraunces',Georgia,serif;color:#e9e4d8}
    #demo-end .tag em{color:#f4c56a}
    #demo-end .url{display:inline-block;margin-top:46px;padding:18px 40px;border-radius:999px;background:#f4c56a;color:#0b0d12;font:700 40px Inter,system-ui,sans-serif}
    #demo-end .cta{margin-top:26px;font:500 28px Inter,system-ui,sans-serif;color:#a9b0c0;letter-spacing:.02em}
  \`;
  const add = () => {
    if (document.getElementById('demo-cursor')) return;
    document.head.append(css);
    const c = document.createElement('div'); c.id = 'demo-cursor';
    c.innerHTML = '<svg width="34" height="34" viewBox="0 0 24 24"><path d="M4 2l15 9-7 1.5L8.5 20z" fill="#fff" stroke="#0b0d12" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    c.style.transform = 'translate(960px,600px)';
    const spot = document.createElement('div'); spot.id = 'demo-spot';
    document.documentElement.append(c, spot);
    addEventListener('mousemove', (e) => { c.style.transform = 'translate(' + (e.clientX - 5) + 'px,' + (e.clientY - 3) + 'px)'; }, true);
    addEventListener('mousedown', (e) => { const r = document.createElement('div'); r.className = 'demo-click'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; document.documentElement.append(r); setTimeout(() => r.remove(), 650); }, true);
    document.body.classList.add('demo-cam');
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else add();
  window.__cam = (fx, fy, z, ms) => {
    const b = document.body; b.style.transitionDuration = (ms ?? 1150) + 'ms';
    if (z <= 1.001) { b.style.transform = ''; return; }
    const sY = scrollY, W = innerWidth, H = innerHeight;
    let tx = W / 2 - z * fx, ty = H / 2 + sY - z * (fy + sY);
    tx = Math.min(0, Math.max(W * (1 - z), tx));
    ty = Math.min(sY * (1 - z) + 0, ty); // never show above the top of the page
    b.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + z + ')';
  };
  window.__spot = (r, pad) => { const s = document.getElementById('demo-spot'); if (!r) { s.style.opacity = 0; return; }
    const p = pad ?? 12; Object.assign(s.style, { left: (r.x - p) + 'px', top: (r.y - p) + 'px', width: (r.width + 2 * p) + 'px', height: (r.height + 2 * p) + 'px', opacity: 1 }); };
  window.__cursor = (on) => { document.getElementById('demo-cursor').style.opacity = on ? 1 : 0; };
})()`;

const seg = process.argv[2];
if (!'ABCD'.includes(seg) || !seg) { console.error('segment A|B|C|D'); process.exit(2); }
const OUT = `${V2}/rec/${seg}`;
rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/frames`, { recursive: true });

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--disable-dev-shm-usage', '--force-color-profile=srgb', '--hide-scrollbars'] });
const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
page.on('crash', () => { console.error('PAGE CRASH'); process.exit(3); });
await page.addInitScript(INIT);
const W = (ms) => page.waitForTimeout(ms);

let mouse = { x: 960, y: 600 };
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const moveTo = async (x, y, ms = 650) => {
  const steps = Math.max(10, Math.round(ms / 16)); const from = { ...mouse };
  for (let i = 1; i <= steps; i++) { const e = ease(i / steps); await page.mouse.move(from.x + (x - from.x) * e, from.y + (y - from.y) * e); await W(ms / steps); }
  mouse = { x, y };
};
const box = async (sel) => { const l = typeof sel === 'string' ? page.locator(sel).first() : sel; return l.boundingBox(); };
// click with a visible cursor that glides in, clicks, then fades out (no idle cursor on screen)
const click = async (sel, { dx = 0, dy = 0, ms = 600, keep = false } = {}) => {
  const b = await box(sel); if (!b) throw new Error('no box ' + sel);
  const x = b.x + b.width / 2 + dx, y = b.y + b.height / 2 + dy;
  if (Math.hypot(x - mouse.x, y - mouse.y) > 500) { mouse = { x: x - 220, y: y + 120 }; await page.mouse.move(mouse.x, mouse.y); }
  await page.evaluate(() => window.__cursor(true));
  await moveTo(x, y, ms); await W(90); await page.mouse.down(); await W(60); await page.mouse.up();
  if (!keep) { await W(350); await page.evaluate(() => window.__cursor(false)); }
};
const hover = async (sel, { ms = 550, dx = 0, dy = 0 } = {}) => { const b = await box(sel); if (!b) return; await page.evaluate(() => window.__cursor(true)); await moveTo(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, ms); };
const cursorOff = () => page.evaluate(() => window.__cursor(false));
// camera on an element (page coords at z=1 are taken from the un-zoomed layout)
const cam = async (sel, z = 1, ms = 1150, ox = 0, oy = 0) => {
  if (!sel || z <= 1.001) { await page.evaluate(() => window.__cam(0, 0, 1, 1150)); return; }
  const r = await page.evaluate(({ s }) => {
    const el = document.querySelector(s); if (!el) return null;
    const prev = document.body.style.transform; document.body.style.transition = 'none'; document.body.style.transform = '';
    const b = el.getBoundingClientRect(); document.body.style.transform = prev; void document.body.offsetWidth; document.body.style.transition = '';
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }, { s: sel });
  if (!r) { console.warn('cam: missing', sel); return; }
  await page.evaluate(({ x, y, z, ms }) => window.__cam(x, y, z, ms), { x: r.x + ox, y: r.y + oy, z, ms });
};
const camXY = (x, y, z, ms = 1150) => page.evaluate((a) => window.__cam(a.x, a.y, a.z, a.ms), { x, y, z, ms });
const spot = async (sel, pad = 12) => { if (!sel) { await page.evaluate(() => window.__spot(null)); return; } const b = await box(sel); await page.evaluate(({ b, pad }) => window.__spot(b, pad), { b, pad }); };
const scrollToEl = async (sel, top = 140) => { await cam(null); await W(400); await page.evaluate(({ s, top }) => { const e = document.querySelector(s); if (e) scrollTo({ top: scrollY + e.getBoundingClientRect().top - top, behavior: 'smooth' }); }, { s: sel, top }); await W(900); };
const waitDone = () => page.waitForSelector('li[data-step=done]', { timeout: 150000 });

// screencast with real timestamps
const cdp = await ctx.newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', (f) => {
  writeFileSync(`${OUT}/frames/${String(frames.length).padStart(6, '0')}.jpg`, Buffer.from(f.data, 'base64'));
  frames.push(f.metadata.timestamp);
  cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => undefined);
});
let t0 = 0; const now = () => Date.now() / 1000 - t0;
const scenes = [];
async function scene(id, fn, pad = 0.25) {
  const start = now(); scenes.push({ id, start });
  await fn(dur(id));
  const left = dur(id) + pad - (now() - start);
  if (left > 0) await W(left * 1000);
  console.log(`scene ${id} ${start.toFixed(2)}s len ${(now() - start).toFixed(2)} (voice ${dur(id).toFixed(2)})`);
}
const startRec = async () => { await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 93, maxWidth: VW, maxHeight: VH, everyNthFrame: 1 }); t0 = Date.now() / 1000; await W(150); };
const ask = async (q) => { await page.fill('#q', q); await page.click('#ask-go'); await waitDone(); await W(800); };
const Q = 'Does sleep deprivation impair working memory?';

await page.goto(URL0, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);

if (seg === 'A') {
  await page.mouse.move(mouse.x, mouse.y);
  await startRec();
  await scene('01', async (d) => {
    await camXY(960, 300, 1.5, 10); await W(200);      // open on the headline, crisp at 1.5x
    await cam('#headline', 1.7, 2600); await W(2700);
    await cam('#hero', 1.15, 1600); await W(Math.max(0, d * 1000 - 3400));
  });
  await scene('02', async (d) => {
    await page.evaluate(() => {
      const o = document.createElement('div'); o.className = 'demo-ov'; o.id = 'demo-problem';
      o.innerHTML = '<div class="bg"></div><div class="in"><h2>The problem with AI writing</h2>' +
        '<p class="row">✗ <s>Sources that don\\u2019t exist</s></p><p class="row">✗ <s>Real papers that never said it</s></p><p class="row"><b>⏱ Hours</b> of checking by hand</p></div>';
      document.documentElement.append(o); requestAnimationFrame(() => o.classList.add('on'));
    });
    const rows = d / 4.2;
    for (let i = 0; i < 3; i++) { await W(i === 0 ? 700 : rows * 1000); await page.evaluate((i) => document.querySelectorAll('#demo-problem .row')[i].classList.add('on'), i); }
    await W(Math.max(300, d * 1000 - 700 - 2 * rows * 1000 - 700));
    await page.evaluate(() => document.getElementById('demo-problem').classList.remove('on'));
    await cam('#ask-form', 1.55, 900);
  }, 0.1);
  await scene('03', async () => {
    await click('#q', { dx: -300, ms: 500 });
    await page.keyboard.type(Q, { delay: 34 });
    await W(250);
    await click('#ask-go', { ms: 450 });
    await W(700);
    await cam('.trace', 1.6, 1000, 0, -120);
    await W(1200);
    await waitDone();
    await cam('#tools', 1.8, 1000);
  }, 0.15);
}

if (seg !== 'A') {
  // off-camera setup for later segments (results come from the same live APIs)
  if (seg === 'B') await ask(Q);
  if (seg === 'D') { /* fresh page */ }
  await page.mouse.move(mouse.x, mouse.y);
}

if (seg === 'B') {
  await cam('#tools', 1.8, 10); await W(400);
  await startRec();
  await scene('04', async (d) => {
    await W(Math.min(3800, d * 450));
    await cam('.trace', 1.6, 1100, 0, -60);
    await W(1300);
    await spot('li[data-step=rank]', 8); await W(1600);
    await spot('li[data-step=evidence]', 8); await W(1400);
    await spot(null);
  }, 0.1);
  await scene('05', async (d) => {
    await cam('.prose', 1.5, 1200); await W(1400);
    await spot('.prose', 14); await W(Math.max(600, d * 1000 * 0.45));
    await spot(null); await cam('.draft-head', 1.7, 1000); await W(1100);
    await spot('#meter', 10);
  }, 0.1);
  await scene('06', async (d) => {
    await spot(null);
    await click('.prose .sent.v-supported', { dx: -100, ms: 500 });
    await W(500);
    await cam('#inspector', 1.55, 1100, 260, 0); await W(1200);
    await page.evaluate(() => {
      const c = document.createElement('div'); c.id = 'demo-chips';
      c.innerHTML = '<h4>Checker rules · every clause</h4><p><i>✓</i>Key terms match</p><p><i>✓</i>Every number appears</p><p><i>✓</i>Same direction of effect</p>';
      document.documentElement.append(c); requestAnimationFrame(() => c.classList.add('on'));
    });
    const step = Math.max(900, (d * 1000 - 3000) / 3.2);
    for (let i = 0; i < 3; i++) { await W(i ? step : 500); await page.evaluate((i) => document.querySelectorAll('#demo-chips p')[i].classList.add('on'), i); if (i === 0) await spot('#inspector .cov', 8); if (i === 1) await spot('#inspector .match', 8); }
  }, 0.1);
  await scene('07', async () => {
    await page.evaluate(() => { const c = document.getElementById('demo-chips'); c.classList.remove('on'); setTimeout(() => c.remove(), 700); });
    await spot(null);
    await cam(null); await W(900);
    await hover('.prose .cite', { ms: 600 }); await W(1500);
    await hover('.prose .cite >> nth=1', { ms: 500 }); await W(1300);
    await cursorOff();
    await click('.prose .sent >> nth=1', { dx: -60, ms: 500 });
    await W(500);
    await cam('#inspector .match', 1.9, 1100); await W(1100);
    await spot('#inspector .match', 10);
  }, 0.1);
  await scene('08', async () => {
    await spot(null);
    await scrollToEl('.conflicts', 160);
    await cam('.conflicts .pair', 1.6, 1100); await W(1200);
    await spot('.conflicts .pair', 10);
  }, 0.15);
}

if (seg === 'C') {
  await startRec();
  await scene('09', async () => {
    await cam('.tabs, [role=tablist]', 1.6, 700);
    await click('#tab-check', { ms: 450 }); await W(300);
    await cam('#check-form', 1.5, 900);
    await click('#draft-sample', { ms: 450 }); await W(700);
    await spot('#draft', 8); await W(1600); await spot(null);
    await click('#check-go', { ms: 450 });
    await W(500); await cam('.trace', 1.5, 900, 0, -60);
    await waitDone(); await W(400);
  }, 0.1);
  await scene('10', async (d) => {
    await cam('.prose', 1.75, 1100); await W(1100);
    await spot('.prose .sent >> nth=0', 8); await W(Math.max(1200, d * 1000 * 0.22));
    await spot('.prose .sent >> nth=1', 8); await W(Math.max(1400, d * 1000 * 0.25));
    await spot(null);
    await cam('.questions li', 1.75, 1100); await W(1000);
    await spot('.questions li .why', 6);
  }, 0.1);
  await scene('11', async () => {
    await spot(null); await cam('.prose', 1.75, 900); await W(900);
    await spot('.prose .sent >> nth=2', 8); await W(1700);
    await spot(null); await cam('.questions', 1.45, 1100); await W(1000);
    await spot('.questions', 10);
  }, 0.1);
}

if (seg === 'D') {
  await startRec();
  await scene('12', async () => {
    await cam('#panel-ask', 1.5, 10); await W(300);
    await click('.sample.ghost', { ms: 450 });
    await W(400); await cam('.trace', 1.5, 900, 0, -80);
    await waitDone(); await W(300);
    await cam('.refusal', 1.7, 1000); await W(900); await spot('.refusal', 10);
  }, 0.15);
  await scene('13', async (d) => {
    await spot(null); await cam(null); await W(500);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' })); await W(600);
    await click('#model-btn', { ms: 500 }); await W(300);
    await cam('#model-pop', 1.7, 1000, -120, 60); await W(1400);
    const byok = page.locator('#model-pop button, #model-pop [role=radio], #model-pop label').filter({ hasText: /own|key/i }).first();
    if (await byok.count()) { await click(byok, { ms: 450 }); await W(1400); }
    await spot('#model-pop', 8); await W(Math.max(800, d * 1000 - 7200));
    await spot(null); await page.keyboard.press('Escape'); await cursorOff();
    await scrollToEl('#how', 120);
    await cam('#how', 1.2, 1200);
  }, 0.1);
  await scene('14', async (d) => {
    await page.evaluate(() => {
      const e = document.createElement('div'); e.id = 'demo-end';
      e.innerHTML = '<div><div class="e"><img src="favicon.svg" alt=""></div><div class="e"><h1>Citebound</h1></div><div class="e"><div class="tag">Write only what you can <em>cite.</em></div></div>' +
        '<div class="e"><span class="url">mogzz2008.github.io/citebound</span></div><div class="e"><div class="cta">Free · runs in your browser · no account · open source on GitHub</div></div></div>';
      document.documentElement.append(e); requestAnimationFrame(() => e.classList.add('on'));
    });
    const els = await page.locator('#demo-end .e').count();
    for (let i = 0; i < els; i++) { await W(i ? 380 : 450); await page.evaluate((i) => document.querySelectorAll('#demo-end .e')[i].classList.add('on'), i); }
    await W(Math.max(1500, d * 1000 - 2300));
  }, 1.6);
}

const end = now();
await cdp.send('Page.stopScreencast');
await W(300);
await browser.close();
let txt = 'ffconcat version 1.0\n';
const base = frames[0];
for (let i = 0; i < frames.length; i++) {
  const next = i + 1 < frames.length ? frames[i + 1] - base : end - (base - t0);
  txt += `file 'frames/${String(i).padStart(6, '0')}.jpg'\nduration ${Math.max(0.001, next - (frames[i] - base)).toFixed(4)}\n`;
}
txt += `file 'frames/${String(frames.length - 1).padStart(6, '0')}.jpg'\n`;
writeFileSync(`${OUT}/frames.ffconcat`, txt);
writeFileSync(`${OUT}/seg.json`, JSON.stringify({ seg, scenes, end, frames: frames.length, firstFrameOffset: base - t0, errors, voice: Object.fromEntries(scenes.map((s) => [s.id, dur(s.id)])) }, null, 1));
console.log(`SEG ${seg} frames ${frames.length}, ${end.toFixed(1)} s, console errors ${errors.length}`);
