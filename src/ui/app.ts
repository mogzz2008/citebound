import { runAgent } from '../core/agent';
import { bibtex, shortAuthor, toMarkdown } from '../core/cite';
import { COMMUNITY_MODEL, type ModelConfig } from '../core/llm';
import { ResponseCache, TOOLS } from '../core/retrieve';
import { contentStems, stem } from '../core/text';
import type { DraftSentence, RunResult, SourceOrigin, StepId, TraceEvent, Verdict } from '../core/types';
import { $, clear, h, reducedMotion } from './dom';
import { countUp, kineticWords, magnetic, ripple, typePlaceholder } from './motion';
import { Sound } from './sound';

const STEP_LABEL: Record<StepId, string> = {
  plan: 'Plan', retrieve: 'Retrieve', rank: 'Rank', evidence: 'Evidence', compose: 'Compose', check: 'Check', conflicts: 'Conflicts', done: 'Result',
};
const VERDICT_LABEL: Record<Verdict, string> = { supported: 'Supported', weak: 'Partly supported', contradicted: 'Contradicted by source', unsupported: 'No source found' };
const SAMPLE_DRAFT =
  'Sleep deprivation impairs working memory. Sleep deprivation improves working memory in all adults by 40%. Coffee fully reverses the deficit within an hour.';
const EXAMPLES = ['Does sleep deprivation impair working memory?', 'Do standing desks reduce lower back pain?', 'Does spaced repetition improve retention?'];

type Mode = 'ask' | 'check';

export class App {
  private mode: Mode = 'ask';
  private ctrl: AbortController | null = null;
  private result: RunResult | null = null;
  private readonly sound = new Sound();
  private readonly cache = new ResponseCache(60 * 60 * 1000, safeSession());
  private stopPlaceholder: () => void = () => undefined;

  mount(): void {
    kineticWords($('#headline'));
    this.stopPlaceholder = typePlaceholder($('#q') as HTMLInputElement, EXAMPLES);
    ($('#draft') as HTMLTextAreaElement).placeholder = 'Paste a paragraph from your essay or lit review…';
    document.querySelectorAll<HTMLElement>('.go, .sample, .ghost-btn, .chip').forEach((b) => {
      magnetic(b);
      ripple(b);
    });
    this.bindTabs();
    this.bindModel();
    this.bindSound();
    $('#ask-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const q = ($('#q') as HTMLInputElement).value.trim();
      if (q) void this.run('ask', q);
      else this.nudge($('#q'));
    });
    $('#check-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const t = ($('#draft') as HTMLTextAreaElement).value.trim();
      if (t) void this.run('check', t);
      else this.nudge($('#draft'));
    });
    document.querySelectorAll<HTMLButtonElement>('.sample[data-q]').forEach((b) =>
      b.addEventListener('click', () => {
        const q = b.dataset.q ?? '';
        const input = $('#q') as HTMLInputElement;
        input.value = q;
        this.stopPlaceholder();
        void this.run('ask', q);
      }),
    );
    $('#draft-sample').addEventListener('click', () => {
      ($('#draft') as HTMLTextAreaElement).value = SAMPLE_DRAFT;
      $('#draft').focus();
    });
    $('#q').addEventListener('focus', () => this.stopPlaceholder(), { once: true });
    $('#cancel').addEventListener('click', () => this.ctrl?.abort());
    $('#copy-md').addEventListener('click', () => this.copy('md'));
    $('#copy-bib').addEventListener('click', () => this.copy('bib'));
    window.addEventListener('resize', () => this.unwire());
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.closePop();
      if (e.key === '/' && document.activeElement === document.body) {
        e.preventDefault();
        (this.mode === 'ask' ? $('#q') : $('#draft')).focus();
      }
    });

    const params = new URLSearchParams(location.search);
    const q = params.get('q');
    const draft = params.get('draft');
    if (draft) {
      this.setMode('check');
      ($('#draft') as HTMLTextAreaElement).value = draft;
      void this.run('check', draft);
    } else if (q) {
      ($('#q') as HTMLInputElement).value = q;
      this.stopPlaceholder();
      void this.run('ask', q);
    }
  }

  private nudge(el: HTMLElement): void {
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
    el.focus();
  }

  private bindTabs(): void {
    document.querySelectorAll<HTMLButtonElement>('.tabs [role=tab]').forEach((t) =>
      t.addEventListener('click', () => this.setMode(t.dataset.mode as Mode)),
    );
    this.moveInk();
  }

  private setMode(mode: Mode): void {
    this.mode = mode;
    document.querySelectorAll<HTMLButtonElement>('.tabs [role=tab]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.mode === mode)));
    $('#panel-ask').hidden = mode !== 'ask';
    $('#panel-check').hidden = mode !== 'check';
    this.moveInk();
  }

  private moveInk(): void {
    const active = document.querySelector<HTMLElement>('.tabs [aria-selected=true]');
    const ink = document.querySelector<HTMLElement>('.tab-ink');
    if (!active || !ink) return;
    ink.style.width = `${active.offsetWidth}px`;
    ink.style.transform = `translateX(${active.offsetLeft}px)`;
  }

  private bindModel(): void {
    const btn = $('#model-btn');
    const pop = $('#model-pop');
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = pop.hidden;
      pop.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('click', (e) => {
      if (!pop.hidden && !pop.contains(e.target as Node)) this.closePop();
    });
    $('#byok').addEventListener('submit', (e) => e.preventDefault());
    const store = safeSession();
    for (const id of ['byok-endpoint', 'byok-model', 'byok-key']) {
      const el = $(`#${id}`) as HTMLInputElement;
      el.value = store?.getItem(`cb-${id}`) ?? '';
      el.addEventListener('input', () => store?.setItem(`cb-${id}`, el.value));
    }
    document.querySelectorAll<HTMLInputElement>('input[name=model]').forEach((r) =>
      r.addEventListener('change', () => {
        $('#byok').hidden = this.modelChoice() !== 'byok';
        const label = { community: 'Community model', byok: 'Your model', off: 'No model' }[this.modelChoice()];
        $('#model-label').textContent = label;
        btn.setAttribute('aria-label', `Drafting model: ${label}`);
        btn.dataset.kind = this.modelChoice();
      }),
    );
  }

  private closePop(): void {
    $('#model-pop').hidden = true;
    $('#model-btn').setAttribute('aria-expanded', 'false');
  }

  private modelChoice(): 'community' | 'byok' | 'off' {
    return (document.querySelector<HTMLInputElement>('input[name=model]:checked')?.value ?? 'community') as 'community' | 'byok' | 'off';
  }

  private model(): ModelConfig | null {
    const c = this.modelChoice();
    if (c === 'off') return null;
    if (c === 'byok') {
      const endpoint = ($('#byok-endpoint') as HTMLInputElement).value.trim() || 'https://api.openai.com/v1/chat/completions';
      const model = ($('#byok-model') as HTMLInputElement).value.trim() || 'gpt-4o-mini';
      const apiKey = ($('#byok-key') as HTMLInputElement).value.trim();
      return { kind: 'byok', endpoint, model, apiKey };
    }
    return COMMUNITY_MODEL;
  }

  private bindSound(): void {
    const b = $('#sound-btn');
    b.addEventListener('click', () => {
      const on = this.sound.toggle();
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', `Sound cues (${on ? 'on' : 'off'})`);
    });
  }

  async run(mode: Mode, input: string): Promise<void> {
    this.ctrl?.abort();
    const ctrl = new AbortController();
    this.ctrl = ctrl;
    document.body.classList.add('has-run', 'running');
    const ws = $('#workspace');
    ws.hidden = false;
    this.unwire();
    clear($('#trace'));
    clear($('#tools'));
    clear($('#sources'));
    clear($('#draft-body'));
    clear($('#meter'));
    $('#exports').hidden = true;
    $('#src-count').textContent = '0';
    $('#draft-kicker').textContent = mode === 'ask' ? 'Drafting' : 'Checking your draft';
    $('#draft-title').textContent = mode === 'ask' ? input : 'Your paragraph, sentence by sentence';
    $('#draft-body').append(skeleton());
    $('#cancel').hidden = false;
    const url = new URL(location.href);
    url.search = mode === 'ask' ? `?q=${encodeURIComponent(input)}` : '';
    history.replaceState(null, '', url);
    ws.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });

    const result = await runAgent({
      mode,
      input,
      model: mode === 'ask' ? this.model() : null,
      signal: ctrl.signal,
      cache: this.cache,
      onTrace: (e) => this.onTrace(e),
    });
    if (this.ctrl !== ctrl) return;
    this.ctrl = null;
    document.body.classList.remove('running');
    $('#cancel').hidden = true;
    this.result = result;
    this.renderTools(result);
    this.renderSources(result);
    this.renderDraft(result, mode);
    this.sound.blip(result.outcome === 'refused' || result.outcome === 'failed' ? 'refuse' : 'done');
  }

  private onTrace(e: TraceEvent): void {
    const list = $('#trace');
    let li = list.querySelector<HTMLLIElement>(`li[data-step="${e.step}"]`);
    if (!li) {
      li = h('li', { 'data-step': e.step, class: 'step enter' },
        h('span', { class: 'node', 'aria-hidden': 'true' }),
        h('span', { class: 'step-name' }, STEP_LABEL[e.step]),
        h('span', { class: 'step-label' }),
        h('span', { class: 'step-detail' }),
        h('time', { class: 'step-time' }));
      list.append(li);
    }
    li.dataset.status = e.status;
    li.querySelector('.step-label')?.replaceChildren(e.label);
    li.querySelector('.step-detail')?.replaceChildren(e.detail ?? '');
    li.querySelector('.step-time')?.replaceChildren(`${(e.at / 1000).toFixed(2)} s`);
    if (e.status === 'ok') this.sound.blip('tick');
    if (e.status === 'warn' || e.status === 'fail') this.sound.blip('warn');
  }

  private renderTools(r: RunResult): void {
    const box = $('#tools');
    (Object.keys(r.toolStatus) as SourceOrigin[]).forEach((id) => {
      const s = r.toolStatus[id];
      if (!s) return;
      const text = s.ok
        ? `${s.data} results · ${s.attempts === 0 ? 'cached' : `${(s.ms / 1000).toFixed(1)} s`}`
        : `${s.error.kind.replace('_', ' ')}${s.attempts > 1 ? ` after ${s.attempts} tries` : ''}`;
      box.append(h('span', { class: `tool ${s.ok ? 'ok' : 'bad'}`, 'data-tool': id }, h('b', {}, TOOLS[id].label), h('span', {}, text)));
    });
  }

  private renderSources(r: RunResult): void {
    const list = $('#sources');
    countUp($('#src-count'), r.sources.length);
    const used = new Set(r.sentences.flatMap((s) => s.cites));
    r.sources.forEach((s, i) => {
      const n = i + 1;
      const quotes = r.evidence.filter((e) => e.ref === n);
      list.append(
        h('li', { class: `src${used.has(n) ? ' used' : ''}${quotes.length ? '' : ' faint'}`, id: `src-${n}`, 'data-ref': n, style: `--i:${i}` },
          h('span', { class: 'num' }, n),
          h('div', { class: 'src-body' },
            h('a', { class: 'src-title', href: s.url, target: '_blank', rel: 'noopener' }, s.title),
            h('p', { class: 'src-meta' }, `${shortAuthor(s)} · ${s.year ?? 'n.d.'}${s.venue ? ` · ${s.venue}` : ''}`),
            h('p', { class: 'src-badges' },
              ...s.seenIn.map((o) => h('span', { class: `badge b-${o}` }, TOOLS[o].label.split(' ')[0])),
              s.citedBy ? h('span', { class: 'badge muted' }, `cited ${s.citedBy.toLocaleString()}×`) : null,
              used.has(n) ? h('span', { class: 'badge cited' }, 'cited in draft') : null,
              quotes.length ? null : h('span', { class: 'badge muted' }, 'off-topic')),
            quotes.length ? h('blockquote', { class: 'src-quote' }, `“${quotes[0].sentence}”`) : null)),
      );
    });
  }

  private renderDraft(r: RunResult, mode: Mode): void {
    const body = $('#draft-body');
    clear(body);
    $('#draft-kicker').textContent =
      r.outcome === 'refused' ? 'Refused' : r.outcome === 'failed' ? 'Could not reach sources' : mode === 'ask' ? `Draft · ${r.composer === 'model' ? 'model-written, source-checked' : 'quoted from evidence'}` : 'Checked';

    if (!r.sentences.length) {
      body.append(
        h('div', { class: `refusal ${r.outcome}` },
          h('div', { class: 'refusal-icon', 'aria-hidden': 'true' }, r.outcome === 'failed' ? '!' : '∅'),
          h('div', {},
            h('p', { class: 'refusal-title' }, r.outcome === 'failed' ? 'No sources reachable' : 'I won’t write this.'),
            h('p', {}, r.refusal ?? ''),
            r.plan.terms.length ? h('p', { class: 'searched' }, 'Searched for: ', ...r.plan.terms.map((t) => h('code', {}, t))) : null,
            r.outcome === 'failed' ? h('button', { class: 'ghost-btn', type: 'button', onclick: () => void this.run(mode, r.plan.question) }, 'Try again') : null)),
      );
      this.renderMeter(r);
      return;
    }

    const para = h('p', { class: 'prose' });
    r.sentences.forEach((s, i) => {
      para.append(this.sentenceEl(s, i, r), ' ');
    });
    body.append(para);
    const inspector = h('div', { class: 'inspector', id: 'inspector', hidden: true });
    body.append(inspector);

    const qs = r.sentences.filter((s) => s.question);
    if (qs.length) {
      body.append(
        h('section', { class: 'questions', 'aria-label': 'Open questions' },
          h('h3', {}, h('span', { class: 'qmark', 'aria-hidden': 'true' }, '?'), `Open questions · ${qs.length}`),
          h('p', { class: 'hint' }, 'These claims failed the citation check, so Citebound asks instead of stating.'),
          h('ul', {}, ...qs.map((s, i) => h('li', { style: `--i:${i}` },
            h('span', { class: 'q' }, s.question ?? ''),
            h('span', { class: `why v-${s.check.verdict}` }, s.check.reasons.slice(-1)[0] ?? VERDICT_LABEL[s.check.verdict]))))),
      );
    }
    if (r.conflicts.length) {
      body.append(
        h('section', { class: 'conflicts', 'aria-label': 'Sources disagree' },
          h('h3', {}, h('span', { class: 'bolt', 'aria-hidden': 'true' }, '⇄'), 'Sources disagree'),
          ...r.conflicts.slice(0, 2).map((c) =>
            h('div', { class: 'pair' },
              h('blockquote', {}, h('button', { class: 'cite', type: 'button', 'data-ref': c.a.ref }, c.a.ref), ` ${c.a.sentence}`),
              h('span', { class: 'vs', 'aria-hidden': 'true' }, 'vs'),
              h('blockquote', {}, h('button', { class: 'cite', type: 'button', 'data-ref': c.b.ref }, c.b.ref), ` ${c.b.sentence}`))),
        ),
      );
    }
    if (r.gaps.length && mode === 'ask') {
      body.append(h('p', { class: 'gaps' }, 'No retrieved abstract mentions: ', ...r.gaps.map((g) => h('code', {}, g))));
    }
    body.querySelectorAll<HTMLButtonElement>('.conflicts .cite').forEach((c) => this.bindCite(c));
    $('#exports').hidden = false;
    this.renderMeter(r);
  }

  private sentenceEl(s: DraftSentence, i: number, r: RunResult): HTMLElement {
    const el = h('span', {
      class: `sent v-${s.check.verdict}`,
      style: `--i:${i}`,
      tabindex: 0,
      role: 'button',
      'aria-label': `${VERDICT_LABEL[s.check.verdict]}: ${s.text}`,
      'data-verdict': s.check.verdict,
    }, h('span', { class: 'sent-text' }, s.text));
    for (const ref of s.cites) {
      const c = h('button', { class: 'cite', type: 'button', 'data-ref': ref, 'aria-label': `Source ${ref}` }, ref);
      this.bindCite(c);
      el.append(' ', c);
    }
    if (!s.cites.length) el.append(' ', h('span', { class: 'nocite', 'aria-hidden': 'true' }, 'no source'));
    const open = (): void => this.inspect(s, el, r);
    el.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.cite')) return;
      open();
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });
    return el;
  }

  private inspect(s: DraftSentence, el: HTMLElement, r: RunResult): void {
    const box = $('#inspector');
    const was = el.classList.contains('open');
    document.querySelectorAll('.sent.open').forEach((x) => x.classList.remove('open'));
    if (was) {
      box.hidden = true;
      return;
    }
    el.classList.add('open');
    clear(box);
    const claim = new Set(contentStems(s.text));
    const ev = s.check.evidence;
    const quote = (e: NonNullable<typeof ev>): HTMLElement => {
      const src = r.sources[e.ref - 1];
      return h('blockquote', { class: 'match' }, ...highlight(e.sentence, claim), h('cite', {}, ` [${e.ref}] ${src ? `${shortAuthor(src)}, ${src.year ?? 'n.d.'}` : ''}`));
    };
    box.append(
      h('p', { class: `verdict v-${s.check.verdict}` }, VERDICT_LABEL[s.check.verdict],
        h('span', { class: 'cov' }, h('i', { style: `--w:${Math.round(s.check.coverage * 100)}%` }), `${Math.round(s.check.coverage * 100)}% term match`)),
      h('ul', { class: 'reasons' }, ...s.check.reasons.map((x) => h('li', {}, x))),
    );
    if (s.check.parts.length > 1) {
      box.append(h('ol', { class: 'clauses' }, ...s.check.parts.map((p) =>
        h('li', { class: `v-${p.verdict}` },
          h('p', { class: 'clause' }, h('span', { class: 'cdot', 'aria-hidden': 'true' }), p.text, h('small', {}, ` · ${VERDICT_LABEL[p.verdict]}, ${Math.round(p.coverage * 100)}%`)),
          p.evidence ? quote(p.evidence) : h('p', { class: 'hint' }, 'No retrieved sentence comes close.')))));
    } else {
      box.append(ev ? quote(ev) : h('p', { class: 'hint' }, 'No retrieved sentence comes close.'));
    }
    box.hidden = false;
    if (ev) this.focusSource(ev.ref, el);
  }

  private bindCite(c: HTMLElement): void {
    const ref = Number(c.dataset.ref);
    const on = (): void => this.focusSource(ref, c);
    c.addEventListener('mouseenter', on);
    c.addEventListener('focus', on);
    c.addEventListener('click', (e) => {
      e.stopPropagation();
      on();
      document.getElementById(`src-${ref}`)?.querySelector<HTMLAnchorElement>('.src-title')?.focus({ preventScroll: true });
    });
    c.addEventListener('mouseleave', () => this.unwire());
    c.addEventListener('blur', () => this.unwire());
  }

  private focusSource(ref: number, from: HTMLElement): void {
    document.querySelectorAll('.src.on').forEach((x) => x.classList.remove('on'));
    const card = document.getElementById(`src-${ref}`);
    if (!card) return;
    card.classList.add('on');
    const rail = card.closest('ol');
    if (rail && rail.scrollHeight > rail.clientHeight) {
      const top = card.offsetTop - rail.offsetTop - 12;
      rail.scrollTo({ top, behavior: reducedMotion() ? 'auto' : 'smooth' });
    }
    window.setTimeout(() => this.wire(from, card), reducedMotion() ? 0 : 260);
  }

  private wire(from: HTMLElement, to: HTMLElement): void {
    const ws = $('#workspace');
    const path = document.getElementById('wire-path');
    if (!path || window.innerWidth < 1000 || !to.classList.contains('on')) return;
    const w = ws.getBoundingClientRect();
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    // Client rects include any CSS scale on an ancestor (page zoom, presentation mode); the SVG draws in local px.
    const s = ws.offsetWidth > 0 ? w.width / ws.offsetWidth : 1;
    const x1 = (a.right - w.left) / s + 2;
    const y1 = (a.top + a.height / 2 - w.top) / s;
    const x2 = (b.left - w.left) / s - 4;
    const y2 = (b.top - w.top) / s + 22;
    const dx = Math.max(40, (x2 - x1) / 2);
    path.setAttribute('d', `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`);
    ws.classList.remove('wired');
    void ws.getBoundingClientRect();
    ws.classList.add('wired');
  }

  private unwire(): void {
    document.getElementById('workspace')?.classList.remove('wired');
    document.querySelectorAll('.src.on').forEach((x) => x.classList.remove('on'));
  }

  private renderMeter(r: RunResult): void {
    const m = $('#meter');
    clear(m);
    const n = r.sentences.length;
    const sup = r.sentences.filter((s) => s.check.verdict === 'supported').length;
    const weak = r.sentences.filter((s) => s.check.verdict === 'weak').length;
    const q = n - sup - weak;
    const bar = h('div', { class: 'bar' },
      h('i', { class: 'b-sup', style: `--w:${n ? (sup / n) * 100 : 0}%` }),
      h('i', { class: 'b-weak', style: `--w:${n ? (weak / n) * 100 : 0}%` }),
      h('i', { class: 'b-q', style: `--w:${n ? (q / n) * 100 : 100}%` }));
    const stat = (cls: string, label: string, v: number): HTMLElement => {
      const num = h('b', {}, '0');
      countUp(num, v);
      return h('span', { class: `stat ${cls}` }, num, label);
    };
    m.append(bar, h('div', { class: 'stats' }, stat('s-sup', 'supported', sup), stat('s-weak', 'partial', weak), stat('s-q', 'refused → questions', q), stat('s-src', 'sources', r.sources.length)));
  }

  private copy(kind: 'md' | 'bib'): void {
    const r = this.result;
    if (!r) return;
    const text = kind === 'md'
      ? toMarkdown(r.plan.question, r.sentences, r.sources)
      : r.sources.map((s, i) => bibtex(s, i + 1)).join('\n\n');
    const done = (ok: boolean): void => {
      const t = $('#toast');
      t.textContent = ok ? (kind === 'md' ? 'Markdown copied' : 'BibTeX copied') : 'Copy blocked by the browser';
      t.classList.remove('show');
      void t.offsetWidth;
      t.classList.add('show');
    };
    if (navigator.clipboard) void navigator.clipboard.writeText(text).then(() => done(true), () => done(false));
    else done(false);
  }
}

function skeleton(): HTMLElement {
  return h('div', { class: 'skeleton', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'));
}

function highlight(sentence: string, claim: Set<string>): (string | HTMLElement)[] {
  return sentence.split(/(\s+)/).map((tok) => {
    const core = tok.toLowerCase().replace(/[^a-z0-9-]/g, '');
    const hit = core && core.split('-').some((p) => p.length > 2 && claim.has(stem(p)));
    return hit ? h('mark', {}, tok) : tok;
  });
}

function safeSession(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
