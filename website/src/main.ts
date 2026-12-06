import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './style.css';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import sample from 'virtual:tracker-sample';
import { initInstall } from './install';

gsap.registerPlugin(ScrollTrigger);
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (reduced) document.documentElement.classList.add('reduced');
const $ = <T extends Element = HTMLElement>(s: string, root: ParentNode = document) => root.querySelector(s) as T | null;
const $$ = <T extends Element = HTMLElement>(s: string, root: ParentNode = document) => [...root.querySelectorAll(s)] as T[];
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};

// ---------------- smooth scroll + masthead ----------------
const lenis = reduced ? null : new Lenis({ lerp: 0.1 });
if (lenis) {
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
$$<HTMLAnchorElement>('a[href^="#"]').forEach((a) =>
  a.addEventListener('click', (e) => {
    const target = $(a.getAttribute('href') ?? '');
    if (!target) return;
    e.preventDefault();
    if (lenis) lenis.scrollTo(target as HTMLElement, { offset: -60 });
    else target.scrollIntoView();
  }),
);
const mast = $('#mast')!;
ScrollTrigger.create({ start: 40, end: 'max', onToggle: (s) => mast.classList.toggle('scrolled', s.isActive) });

// ---------------- hero ----------------
const stAir = $('#st-air')!;
const stBnc = $('#st-bnc')!;
let city: { setQuiet(on: boolean): void } | null = null;
void import('./city').then(({ createCity }) => {
  city = createCity({
    canvas: $<HTMLCanvasElement>('#city')!,
    tip: $('#city-tip')!,
    domains: sample.domains.map(([d]) => d),
    reduced,
    onStats: (air, bnc) => {
      stAir.textContent = String(air);
      stBnc.textContent = String(bnc);
    },
  });
  city.setQuiet($('#quiet-toggle')!.getAttribute('aria-checked') === 'true');
});
$('#ds-version')!.textContent = 'open tracker list';
const toggle = $<HTMLButtonElement>('#quiet-toggle')!;
const headline = $('.headline')!;
const lines = $$('.headline .hl');
const COPY = {
  off: ['Every site has', '<em>a drone.</em>'],
  on: ['Home is', '<em>quiet now.</em>'],
};
toggle.addEventListener('click', () => {
  const on = toggle.getAttribute('aria-checked') !== 'true';
  toggle.setAttribute('aria-checked', String(on));
  $('#quiet-state')!.textContent = on ? 'on' : 'off';
  city?.setQuiet(on);
  $('#city-note')!.textContent = on
    ? 'Dome up. Trackers bounce off and learn nothing.'
    : 'Flip it, or hover a building to see who is watching.';
  const copy = on ? COPY.on : COPY.off;
  gsap.to(lines, {
    yPercent: 105,
    duration: reduced ? 0 : 0.35,
    ease: 'power3.in',
    stagger: 0.05,
    onComplete: () => {
      lines.forEach((l, i) => (l.innerHTML = copy[i]!));
      headline.classList.toggle('quiet', on);
      gsap.fromTo(lines, { yPercent: -105 }, { yPercent: 0, duration: reduced ? 0 : 0.6, ease: 'power3.out', stagger: 0.06 });
    },
  });
});

function heroIn() {
  if (reduced) return;
  gsap.from('.headline .hl', { yPercent: 110, duration: 1.2, ease: 'expo.out', stagger: 0.12, delay: 0.15 });
  gsap.from(['.kicker', '.lede', '.quiet-switch', '.hero-src', '.city-stats', '.mast'], { opacity: 0, y: 16, duration: 0.9, ease: 'power3.out', stagger: 0.08, delay: 0.5 });
}

// ---------------- facts ----------------
$$('[data-count]').forEach((n) => {
  const key = n.dataset.count as 'domainCount' | 'entityCount';
  const target = sample[key];
  const o = { v: 0 };
  const fmt = () => (n.textContent = Math.round(o.v).toLocaleString('en-US'));
  if (reduced) {
    o.v = target;
    fmt();
    return;
  }
  gsap.to(o, { v: target, duration: 1.8, ease: 'power2.out', onUpdate: fmt, scrollTrigger: { trigger: n, start: 'top 90%', once: true } });
});

// ---------------- section heads: line wipe ----------------
if (!reduced) {
  $$('.sec-head h2, .inst-head h2, .outro-big, .promise-notes, .card, .faq-cols, .terms').forEach((h) =>
    gsap.from(h, { clipPath: 'inset(0 0 100% 0)', y: 30, duration: 1.1, ease: 'expo.out', scrollTrigger: { trigger: h, start: 'top 85%', once: true } }),
  );
  $$('.sec-head p, .footnote').forEach((p) => gsap.from(p, { opacity: 0, y: 14, duration: 0.8, scrollTrigger: { trigger: p, start: 'top 90%', once: true } }));
  gsap.from('.index li', { opacity: 0, x: -30, duration: 0.7, ease: 'power3.out', stagger: 0.07, clearProps: 'opacity,transform', scrollTrigger: { trigger: '.index', start: 'top 80%', once: true } });
}

initInstall(reduced);

// ---------------- anatomy ----------------
type Kind = 't' | 'e' | 'u' | 'f';
const WIRE: { host: string; what: string; kind: Kind; parts: string[] }[] = [
  { host: 'news.localhost', what: 'the news site itself', kind: 'f', parts: ['page'] },
  { host: 'cdn-sim.localhost', what: 'image & font delivery', kind: 'e', parts: ['cdn', 'page'] },
  { host: 'adnet-sim.localhost', what: 'ad company', kind: 't', parts: ['ads'] },
  { host: 's1.adnet-sim.localhost', what: 'ad company · invisible pixel', kind: 't', parts: ['ads'] },
  { host: 'metrics-sim.localhost', what: 'visitor counting', kind: 't', parts: ['page', 'ads'] },
  { host: 'fp-sim.localhost', what: 'fingerprinting', kind: 't', parts: ['page'] },
  { host: 'social-sim.localhost', what: 'social network', kind: 't', parts: ['social'] },
  { host: 'pay-sim.localhost', what: 'payment provider', kind: 'e', parts: ['pay'] },
  { host: 'widgets-sim.localhost', what: 'unidentified service', kind: 'u', parts: ['widget'] },
];
const PARTS: Record<string, { name: string; tag: string; body: string }> = {
  page: {
    name: 'The article',
    tag: 'Mostly trackers',
    body: 'The text comes from the news site itself, but the page also quietly loads a visitor-counting service and a script that measures your browser to fingerprint you.',
  },
  cdn: {
    name: 'The photo',
    tag: 'Needed',
    body: 'Images and fonts come from a delivery service so the page loads fast. The page needs it to work, so QuietWeb never blocks it.',
  },
  ads: {
    name: 'The ad',
    tag: 'Trackers',
    body: 'The ad brings in an ad company. It drops an invisible “pixel” and a tracking cookie, so it can recognise you on every other site that shows its ads.',
  },
  social: {
    name: 'The like button',
    tag: 'Tracker',
    body: "The button loads code from a social network. Even if you never click it, the network learns you read this article and sets a cookie to remember you.",
  },
  pay: {
    name: 'The subscribe button',
    tag: 'Needed',
    body: 'A payment provider handles the subscription. It is needed for paying, so QuietWeb leaves it alone.',
  },
  widget: {
    name: 'The weather widget',
    tag: 'Unknown',
    body: "The widget calls a service QuietWeb doesn't recognise. It isn't blocked, but it's flagged so you can decide for yourself.",
  },
};
const wireList = $('#wire-list')!;
const wireItems = WIRE.map((w) => {
  const li = el('li', { className: `k-${w.kind}` }, el('i'), el('span', {}, w.host), el('small', {}, w.what));
  wireList.append(li);
  return { li, w };
});
const wireCount = $('#wire-count')!;
const wireTitle = $('#wire-title')!;
const explain = $('#explain')!;
const exTag = $('#ex-tag')!;
const exTitle = $('#ex-title')!;
const exBody = $('#ex-body')!;
const DEFAULT_EX = [exTag.textContent!, exTitle.textContent!, exBody.textContent!] as const;
wireCount.textContent = String(WIRE.length);
const mock = $('.mock')!;
const focusPart = (part: string | null) => {
  mock.classList.toggle('focus', !!part);
  explain.classList.toggle('on', !!part);
  $$('[data-part]', mock).forEach((p) => p.classList.toggle('on', p.dataset.part === part));
  let n = 0;
  wireItems.forEach(({ li, w }) => {
    const hit = !!part && w.parts.includes(part);
    if (hit) n++;
    li.classList.toggle('hit', hit);
    li.classList.toggle('dim', !!part && !hit);
  });
  const info = part ? PARTS[part] : undefined;
  exTag.textContent = info ? info.tag : DEFAULT_EX[0];
  exTitle.textContent = info ? info.name : DEFAULT_EX[1];
  exBody.textContent = info ? info.body : DEFAULT_EX[2];
  explain.dataset.kind = info ? info.tag.toLowerCase().replace(/\s.*/, '') : '';
  wireTitle.textContent = part ? `Brought in by ${info!.name.toLowerCase()}` : 'Everything this page contacted';
  wireCount.textContent = part ? `${n} of ${WIRE.length}` : String(WIRE.length);
};
$$('[data-part]', mock).forEach((p) => {
  p.tabIndex = 0;
  p.addEventListener('pointerenter', () => focusPart(p.dataset.part!));
  p.addEventListener('focus', () => focusPart(p.dataset.part!));
  p.addEventListener('click', () => focusPart(p.dataset.part!));
});
mock.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'mouse') focusPart(null);
});
mock.addEventListener('focusout', (e) => {
  if (!mock.contains(e.relatedTarget as Node)) focusPart(null);
});
if (!reduced) gsap.from('#wire-list li', { opacity: 0, y: 10, duration: 0.5, stagger: 0.06, clearProps: 'opacity,transform', scrollTrigger: { trigger: '.wire', start: 'top 85%', once: true } });

// ---------------- receipt (computed locally, nothing sent) ----------------
function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0').toUpperCase();
}
type Row = [label: string, value: string, bits: number];
function collect(): Row[] {
  const n = navigator as Navigator & { deviceMemory?: number; globalPrivacyControl?: boolean; userAgentData?: { brands: { brand: string; version: string }[]; platform: string } };
  const brands = n.userAgentData?.brands.filter((b) => !/not.?a.?brand/i.test(b.brand)).map((b) => `${b.brand} ${b.version}`).join(', ');
  let gpu = 'hidden';
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    if (gl && ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)).replace(/^ANGLE \(|\)$/g, '');
  } catch {
    /* blocked */
  }
  let canvasId = 'blocked';
  try {
    const c = document.createElement('canvas');
    c.width = 220;
    c.height = 40;
    const x = c.getContext('2d')!;
    x.font = '16px Arial';
    x.fillStyle = '#f60';
    x.fillRect(100, 2, 60, 18);
    x.fillStyle = '#069';
    x.fillText('QuietWeb receipt 😃', 4, 22);
    canvasId = fnv(c.toDataURL());
  } catch {
    /* blocked */
  }
  const fonts = ['Segoe UI', 'Calibri', 'Helvetica Neue', 'Ubuntu', 'Roboto', 'Menlo', 'Consolas', 'Comic Sans MS', 'Georgia', 'Noto Sans', 'Cambria', 'Futura'];
  const found = fonts.filter((f) => document.fonts.check(`12px "${f}"`)).length;
  return [
    ['BROWSER', brands || n.userAgent.split(') ').pop() || 'unknown', 3],
    ['COMPUTER', n.userAgentData?.platform || n.platform || 'unknown', 2],
    ['LANGUAGES', (n.languages ?? [n.language]).join(', '), 4],
    ['TIME ZONE', Intl.DateTimeFormat().resolvedOptions().timeZone, 4],
    ['SCREEN', `${screen.width}×${screen.height} @${devicePixelRatio}x`, 4],
    ['COLOURS', `${screen.colorDepth}-bit`, 1],
    ['PROCESSOR CORES', String(n.hardwareConcurrency ?? 'hidden'), 2],
    ['MEMORY', n.deviceMemory ? `${n.deviceMemory} GB` : 'hidden', n.deviceMemory ? 1 : 0],
    ['TOUCH SCREEN', n.maxTouchPoints ? `${n.maxTouchPoints} points` : 'none', 1],
    ['GRAPHICS CARD', gpu, gpu === 'hidden' ? 0 : 7],
    ['DRAWING TEST', canvasId, canvasId === 'blocked' ? 0 : 8],
    ['FONTS INSTALLED', `${found} of ${fonts.length} checked`, 4],
    ['DO NOT TRACK', n.doNotTrack === '1' ? 'on' : 'off', 1],
    ['PRIVACY SIGNAL', n.globalPrivacyControl ? 'on' : 'off', 1],
  ];
}
let printing = 0;
function printReceipt() {
  const id = ++printing;
  const rows = collect();
  const list = $('#r-items')!;
  list.replaceChildren();
  $('#r-date')!.textContent = new Date().toLocaleString();
  $('#r-bits')!.textContent = '—';
  $('#r-hash')!.textContent = '————————';
  $('#r-bar')!.replaceChildren();
  const items = rows.map(([k, v, bits]) => {
    const li = el('li', {}, el('span', { className: 'k' }, k), el('span', { className: 'dots' }), el('span', { className: `v${bits >= 7 ? ' hi' : ''}`, title: v }, v));
    list.append(li);
    return li;
  });
  const exposed = rows.filter((r) => r[2] > 0).length;
  const values = rows.map((r) => r[1]);
  const hash = fnv(values.join('|')) + fnv([...values].reverse().join('#'));
  const finish = () => {
    if (id !== printing) return;
    $('#r-bits')!.textContent = `${exposed} of ${rows.length}`;
    $('#r-hash')!.textContent = hash.slice(0, 8);
    const bar = $('#r-bar')!;
    for (const ch of hash) {
      const v = parseInt(ch, 16);
      const ink = el('i');
      ink.style.width = `${1 + (v % 4)}px`;
      const gap = el('span');
      gap.style.width = `${1 + (v >> 2)}px`;
      bar.append(ink, gap);
    }
  };
  if (reduced) {
    items.forEach((li) => li.classList.add('in'));
    finish();
    return;
  }
  items.forEach((li, i) =>
    setTimeout(() => {
      if (id === printing) li.classList.add('in');
    }, 90 * i),
  );
  setTimeout(finish, 90 * items.length + 150);
}
ScrollTrigger.create({ trigger: '#receipt-paper', start: 'top 85%', once: true, onEnter: printReceipt });
$('#reprint')!.addEventListener('click', printReceipt);
const stage = $('.receipt-stage')!;
const paper = $('#receipt-paper')!;
if (!reduced) {
  stage.addEventListener('pointermove', (e) => {
    const r = paper.getBoundingClientRect();
    paper.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 16}deg`);
    paper.style.setProperty('--rx', `${(0.5 - (e.clientY - r.top) / r.height) * 10}deg`);
  });
  stage.addEventListener('pointerleave', () => {
    paper.style.setProperty('--ry', '-6deg');
    paper.style.setProperty('--rx', '8deg');
  });
}

// ---------------- report card ----------------
{
  const items = $$('#card-lines li');
  const total = items.reduce((s, li) => s + Number(li.dataset.v), 0);
  const score = $('#card-score')!;
  const stamp = $('#stamp')!;
  const st = { p: 0 };
  let stamped = false;
  const render = () => {
    score.textContent = String(Math.round(100 - total * st.p));
    items.forEach((li) => {
      const v = Math.round(Number(li.dataset.v) * st.p);
      li.querySelector('b')!.textContent = v ? `−${v}` : '0';
      li.classList.toggle('zero', v === 0);
    });
    if (st.p > 0.97 && !stamped) {
      stamped = true;
      gsap.to(stamp, { opacity: 1, scale: 1, rotate: -12, duration: reduced ? 0 : 0.35, ease: 'back.out(2.2)' });
    } else if (st.p < 0.9 && stamped) {
      stamped = false;
      gsap.to(stamp, { opacity: 0, scale: 2.4, duration: 0.2 });
    }
  };
  render();
  if (reduced) {
    st.p = 1;
    render();
  } else gsap.to(st, { p: 1, ease: 'none', onUpdate: render, scrollTrigger: { trigger: '.card', start: 'top 70%', end: 'bottom 60%', scrub: 0.5 } });
}

// ---------------- promise: light up word by word ----------------
{
  const spans = $$('.promise-line span');
  if (reduced) spans.forEach((s) => s.classList.add('lit'));
  else
    ScrollTrigger.create({
      trigger: '.promise-line',
      start: 'top 75%',
      end: 'bottom 45%',
      scrub: true,
      onUpdate: (s) => spans.forEach((sp, i) => sp.classList.toggle('lit', s.progress > i / spans.length)),
    });
}

void document.fonts.ready.then(() => {
  heroIn();
  ScrollTrigger.refresh();
});
