import { reducedMotion } from './dom';

/** Count a number up inside an element. */
export function countUp(el: HTMLElement, to: number, ms = 700): void {
  if (reducedMotion() || to === 0) {
    el.textContent = String(to);
    return;
  }
  const start = performance.now();
  const step = (now: number): void => {
    const t = Math.min(1, (now - start) / ms);
    el.textContent = String(Math.round(to * (1 - (1 - t) ** 3)));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Buttons lean toward the pointer a few pixels: feels alive, stays readable. */
export function magnetic(el: HTMLElement, strength = 6): void {
  if (reducedMotion()) return;
  el.addEventListener('pointermove', (e) => {
    const r = el.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width - 0.5) * strength;
    const y = ((e.clientY - r.top) / r.height - 0.5) * strength;
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  });
  el.addEventListener('pointerleave', () => {
    el.style.transform = '';
  });
}

/** Ink ripple from the click point. */
export function ripple(el: HTMLElement): void {
  el.addEventListener('pointerdown', (e) => {
    if (reducedMotion()) return;
    const r = el.getBoundingClientRect();
    const dot = document.createElement('span');
    dot.className = 'ripple';
    const size = Math.max(r.width, r.height) * 2;
    dot.style.width = dot.style.height = `${size}px`;
    dot.style.left = `${e.clientX - r.left - size / 2}px`;
    dot.style.top = `${e.clientY - r.top - size / 2}px`;
    el.append(dot);
    dot.addEventListener('animationend', () => dot.remove(), { once: true });
  });
}

/** Split a heading into words that rise in one after another. */
export function kineticWords(el: HTMLElement, delayMs = 70): void {
  const text = el.textContent ?? '';
  el.textContent = '';
  el.setAttribute('aria-label', text);
  text.split(/(\s+)/).forEach((w, i) => {
    if (/^\s+$/.test(w)) {
      el.append(' ');
      return;
    }
    const outer = document.createElement('span');
    outer.className = 'kw';
    outer.setAttribute('aria-hidden', 'true');
    const inner = document.createElement('span');
    inner.textContent = w;
    inner.style.animationDelay = `${(i / 2) * delayMs}ms`;
    outer.append(inner);
    el.append(outer);
  });
}

/** Cycle a placeholder through examples with a typing effect. */
export function typePlaceholder(input: HTMLInputElement | HTMLTextAreaElement, examples: string[]): () => void {
  if (reducedMotion()) {
    input.placeholder = examples[0] ?? '';
    return () => undefined;
  }
  let i = 0;
  let pos = 0;
  let dir = 1;
  let timer = 0;
  const tick = (): void => {
    const ex = examples[i % examples.length];
    pos += dir;
    input.placeholder = ex.slice(0, pos) + (dir > 0 ? '▍' : '');
    let wait = dir > 0 ? 38 : 16;
    if (pos >= ex.length) {
      dir = -1;
      wait = 2200;
    } else if (pos <= 0) {
      dir = 1;
      i++;
      wait = 300;
    }
    timer = window.setTimeout(tick, wait);
  };
  timer = window.setTimeout(tick, 900);
  return () => window.clearTimeout(timer);
}
