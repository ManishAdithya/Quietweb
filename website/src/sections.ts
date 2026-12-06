/** Interactivity for sections 01-05, the promise band, the FAQ chat and the tracker marquee. */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

const $ = <T extends Element = HTMLElement>(s: string, root: ParentNode = document) => root.querySelector(s) as T | null;
const $$ = <T extends Element = HTMLElement>(s: string, root: ParentNode = document) => [...root.querySelectorAll(s)] as T[];
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const SVG = 'http://www.w3.org/2000/svg';
const onView = (node: Element, cb: (inView: boolean) => void, threshold = 0.3) =>
  new IntersectionObserver(([e]) => cb(!!e?.isIntersecting), { threshold }).observe(node);

export function initSections(reduced: boolean, domains: string[]) {
  marquee(domains);
  flips(reduced);
  const mini = $<SVGGElement>('.fp-mini');
  if (mini) drawPrint(mini, '5be1c0d7');
  anatomy();
  scan(reduced);
  features(reduced);
  report(reduced);
  promise();
  useSteps(reduced);
  chat(reduced);
}

// ---------------- facts marquee ----------------
function marquee(domains: string[]) {
  const track = $('#mq');
  if (!track) return;
  const list = domains.slice(0, 36);
  for (const d of [...list, ...list]) track.append(el('span', {}, d));
}

// ---------------- 01 flip cards ----------------
function flips(reduced: boolean) {
  $$<HTMLButtonElement>('.flip').forEach((card) => {
    card.addEventListener('click', () => card.setAttribute('aria-pressed', String(card.getAttribute('aria-pressed') !== 'true')));
    if (reduced) return;
    card.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 14}deg`);
      card.style.setProperty('--rx', `${(0.5 - (e.clientY - r.top) / r.height) * 10}deg`);
    });
    card.addEventListener('pointerleave', () => {
      card.style.setProperty('--ry', '0deg');
      card.style.setProperty('--rx', '0deg');
    });
  });
}

// ---------------- 02 anatomy (x-ray wires) ----------------
type Kind = 't' | 'e' | 'u' | 'f';
const WIRE: { host: string; what: string; kind: Kind; parts: string[] }[] = [
  { host: 'news.localhost', what: 'the site itself', kind: 'f', parts: ['page'] },
  { host: 'cdn-sim.localhost', what: 'images & fonts', kind: 'e', parts: ['cdn', 'page'] },
  { host: 'adnet-sim.localhost', what: 'ad company', kind: 't', parts: ['ads'] },
  { host: 's1.adnet-sim.localhost', what: 'invisible pixel', kind: 't', parts: ['ads'] },
  { host: 'metrics-sim.localhost', what: 'visitor counting', kind: 't', parts: ['page', 'ads'] },
  { host: 'fp-sim.localhost', what: 'fingerprinting', kind: 't', parts: ['page'] },
  { host: 'social-sim.localhost', what: 'social network', kind: 't', parts: ['social'] },
  { host: 'pay-sim.localhost', what: 'payments', kind: 'e', parts: ['pay'] },
  { host: 'widgets-sim.localhost', what: 'unidentified', kind: 'u', parts: ['widget'] },
];
const KIND_COLOR: Record<Kind, string> = { t: '#ff5a4d', e: '#4d7cff', u: '#f2b544', f: '#b9b6ae' };
const PARTS: Record<string, { name: string; tag: string; body: string }> = {
  page: { name: 'The article', tag: 'Mostly trackers', body: 'The text comes from the news site itself, but the page also quietly loads a visitor-counting service and a script that measures your browser to fingerprint you.' },
  cdn: { name: 'The photo', tag: 'Needed', body: 'Images and fonts come from a delivery service so the page loads fast. The page needs it to work, so QuietWeb never blocks it.' },
  ads: { name: 'The ad', tag: 'Trackers', body: 'The ad brings in an ad company. It drops an invisible “pixel” and a tracking cookie, so it can recognise you on every other site that shows its ads.' },
  social: { name: 'The like button', tag: 'Tracker', body: 'The button loads code from a social network. Even if you never click it, the network learns you read this article and sets a cookie to remember you.' },
  pay: { name: 'The subscribe button', tag: 'Needed', body: 'A payment provider handles the subscription. It is needed for paying, so QuietWeb leaves it alone.' },
  widget: { name: 'The weather widget', tag: 'Unknown', body: "The widget calls a service QuietWeb doesn't recognise. It isn't blocked, but it's flagged so you can decide for yourself." },
};

function anatomy() {
  const grid = $('#xr-grid');
  const mock = $('.mock');
  const svg = $<SVGSVGElement>('#xr-wires');
  const list = $('#wire-list');
  if (!grid || !mock || !svg || !list) return;
  const nodes = WIRE.map((w) => {
    const li = el('li', { className: `k-${w.kind}` }, el('i'), el('span', {}, w.host), el('small', {}, w.what));
    list.append(li);
    return { li, w };
  });
  const explain = $('#explain')!;
  const [exTag, exTitle, exBody] = [$('#ex-tag')!, $('#ex-title')!, $('#ex-body')!];
  const DEFAULT = [exTag.textContent!, exTitle.textContent!, exBody.textContent!] as const;
  const count = $('#wire-count')!;
  const title = $('#wire-title')!;
  const xbtn = $<HTMLButtonElement>('#xray')!;
  let xray = false;
  let focused: string | null = null;

  function draw() {
    svg!.replaceChildren();
    if (getComputedStyle(svg!).display === 'none') return;
    const g = grid!.getBoundingClientRect();
    const parts = focused ? [focused] : xray ? Object.keys(PARTS) : [];
    for (const part of parts) {
      const src = $(`[data-part="${part}"]`, mock!);
      if (!src) continue;
      const s = src.getBoundingClientRect();
      for (const { li, w } of nodes) {
        if (!w.parts.includes(part)) continue;
        const n = li.getBoundingClientRect();
        const sx = s.right - g.left;
        const sy = s.top + s.height / 2 - g.top;
        const ex = n.left - g.left;
        const ey = n.top + n.height / 2 - g.top;
        const path = document.createElementNS(SVG, 'path');
        path.setAttribute('d', `M${sx},${sy} C${sx + 90},${sy} ${ex - 90},${ey} ${ex},${ey}`);
        path.setAttribute('stroke', KIND_COLOR[w.kind]);
        svg!.append(path);
        path.style.setProperty('--len', String(path.getTotalLength()));
        for (const [cx, cy] of [[sx, sy], [ex, ey]] as const) {
          const c = document.createElementNS(SVG, 'circle');
          c.setAttribute('cx', String(cx));
          c.setAttribute('cy', String(cy));
          c.setAttribute('r', '4.5');
          c.setAttribute('fill', KIND_COLOR[w.kind]);
          svg!.append(c);
        }
      }
    }
  }

  function focus(part: string | null) {
    focused = part;
    mock!.classList.toggle('focus', !!part);
    $$('[data-part]', mock!).forEach((p) => p.classList.toggle('on', p.dataset.part === part));
    let n = 0;
    nodes.forEach(({ li, w }) => {
      const hit = !!part && w.parts.includes(part);
      if (hit) n++;
      li.classList.toggle('hit', hit);
      li.classList.toggle('dim', !!part && !hit);
    });
    const info = part ? PARTS[part] : undefined;
    exTag.textContent = info ? info.tag : DEFAULT[0];
    exTitle.textContent = info ? info.name : DEFAULT[1];
    exBody.textContent = info ? info.body : DEFAULT[2];
    explain.dataset.kind = info ? info.tag.toLowerCase().replace(/\s.*/, '') : '';
    count.textContent = part ? `${n}` : String(WIRE.length);
    title.textContent = part ? `of ${WIRE.length} addresses brought in by ${info!.name.toLowerCase()}` : 'addresses contacted by this one page';
    draw();
  }
  $$('[data-part]', mock).forEach((p) => {
    p.tabIndex = 0;
    p.addEventListener('pointerenter', () => focus(p.dataset.part!));
    p.addEventListener('focus', () => focus(p.dataset.part!));
    p.addEventListener('click', () => focus(p.dataset.part!));
  });
  mock.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') focus(null);
  });
  xbtn.addEventListener('click', () => {
    xray = !xray;
    xbtn.setAttribute('aria-checked', String(xray));
    $('#xray-state')!.textContent = xray ? 'on' : 'off';
    mock.classList.toggle('xray', xray);
    focus(null);
  });
  new ResizeObserver(draw).observe(grid);
}

// ---------------- 03 fingerprint scan ----------------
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
    ['SCREEN', `${screen.width}×${screen.height} @${+devicePixelRatio.toFixed(2)}x`, 4],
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

/** Draw a fingerprint whose ridge pattern is seeded by the visitor's own hash. */
function drawPrint(target: SVGElement, hash: string) {
  let seed = parseInt(hash.slice(0, 8), 16) || 1;
  const rnd = () => ((seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) ^ (seed + 0x9e3779b9)) >>> 0) / 4294967296;
  // A "loop" print: nested hairpin ridges around a core, opening toward one lower corner,
  // gently warped and cut to the outline of a fingertip. The hash picks the details.
  const side = rnd() < 0.5 ? -1 : 1;
  const open = (Math.PI / 2) * (1 - side * (0.35 + rnd() * 0.25)); // opening direction, toward lower-left or lower-right
  const cx = -side * (4 + rnd() * 12);
  const cy = -22 + rnd() * 18;
  const bend = (rnd() - 0.5) * 0.0024;
  const p1 = rnd() * 6.28;
  const p2 = rnd() * 6.28;
  const RX = 86;
  const RY = 110;
  const cos = Math.cos(open);
  const sin = Math.sin(open);
  const inside = (x: number, y: number) => (x / RX) ** 2 + ((y - 2) / RY) ** 2 < (y > 0 ? 1 - (y / RY) * 0.06 : 1);
  target.replaceChildren();
  for (let i = 0; i < 24; i++) {
    const r = 3 + i * 6.4;
    const flare = (x: number) => x * 0.02;
    const local: [number, number][] = [];
    for (let x = 240; x > 0; x -= 3) local.push([x, -(r + flare(x)) + bend * x * x]);
    for (let a = -Math.PI / 2; a <= Math.PI / 2; a += 0.12 / Math.max(1, r / 12)) local.push([-Math.cos(a) * r * 1.25, Math.sin(a) * r]);
    for (let x = 0; x <= 240; x += 3) local.push([x, r + flare(x) + bend * x * x]);
    // rotate into place, warp gently, then split wherever it leaves the fingertip or the ridge breaks
    let run: string[] = [];
    const flush = () => {
      if (run.length > 4) {
        const p = document.createElementNS(SVG, 'path');
        p.setAttribute('d', 'M' + run.join('L'));
        p.setAttribute('pathLength', '1');
        p.style.transitionDelay = `${i * 40}ms`;
        target.append(p);
      }
      run = [];
    };
    let gap = 0;
    for (const [lx, ly] of local) {
      let x = cx + lx * cos - ly * sin;
      let y = cy + lx * sin + ly * cos;
      x += 2.2 * Math.sin(y * 0.045 + p1);
      y += 2.2 * Math.sin(x * 0.05 + p2);
      if (!inside(x, y)) {
        flush();
        continue;
      }
      if (gap > 0) {
        gap--;
        continue;
      }
      if (run.length > 12 && rnd() < 0.012) {
        flush();
        gap = 2 + Math.floor(rnd() * 3);
        continue;
      }
      run.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    flush();
  }
}

function scan(reduced: boolean) {
  const box = $('.scan');
  const svg = $<SVGSVGElement>('#fp');
  if (!box || !svg) return;
  let run = 0;
  function go() {
    const id = ++run;
    const rows = collect();
    const values = rows.map((r) => r[1]);
    const hash = fnv(values.join('|')) + fnv([...values].reverse().join('#'));
    const list = $('#r-items')!;
    list.replaceChildren();
    $('#r-bits')!.textContent = '—';
    $('#r-hash')!.textContent = '————————';
    $('#r-date')!.textContent = `Scanned ${new Date().toLocaleTimeString()}`;
    drawPrint(svg!, hash);
    svg!.classList.remove('drawn');
    box!.classList.add('scanning');
    const items = rows.map(([k, v, bits]) => {
      const w = el('span', { className: 'w', title: 'How much this helps identify you' });
      for (let d = 0; d < 4; d++) w.append(el('i', { className: d < Math.ceil(bits / 2) ? 'on' : '' }));
      const li = el('li', {}, el('span', { className: 'k' }, k), w, el('span', { className: 'v', title: v }, v));
      list.append(li);
      return li;
    });
    const finish = () => {
      if (id !== run) return;
      box!.classList.remove('scanning');
      $('#r-bits')!.textContent = `${rows.filter((r) => r[2] > 0).length} of ${rows.length}`;
      $('#r-hash')!.textContent = hash.slice(0, 8);
    };
    requestAnimationFrame(() => requestAnimationFrame(() => svg!.classList.add('drawn')));
    if (reduced) {
      items.forEach((li) => li.classList.add('in'));
      finish();
      return;
    }
    items.forEach((li, i) => setTimeout(() => id === run && li.classList.add('in'), 110 * i));
    setTimeout(finish, 110 * items.length + 300);
  }
  ScrollTrigger.create({ trigger: box, start: 'top 80%', once: true, onEnter: go });
  $('#reprint')!.addEventListener('click', go);
}

// ---------------- 04 features console ----------------
function features(reduced: boolean) {
  const root = $('#feat');
  if (!root) return;
  const tabs = $$<HTMLButtonElement>('.feat-tabs button', root);
  const panels = $$('.fp', root);
  let cur = 0;
  // autoplay only where panels share a fixed height (wide screens), so the page never jumps
  let auto = !reduced && matchMedia('(min-width: 1001px)').matches;
  let inView = false;
  let timer = 0;
  const counter = $('.bk-n', root)!;
  function show(i: number) {
    cur = i;
    tabs.forEach((t, j) => {
      t.setAttribute('aria-selected', String(j === i));
      const bar = t.querySelector('i')!;
      bar.style.animation = 'none';
      void bar.offsetWidth;
      bar.style.animation = '';
    });
    panels.forEach((p, j) => p.classList.toggle('on', j === i));
    if (i === 4) {
      const o = { v: 0 };
      gsap.to(o, { v: 5, duration: reduced ? 0 : 1.2, delay: reduced ? 0 : 0.8, ease: 'power2.out', onUpdate: () => (counter.textContent = String(Math.round(o.v))) });
    }
    clearTimeout(timer);
    root!.classList.toggle('auto', auto);
    if (auto && inView) timer = window.setTimeout(() => show((cur + 1) % tabs.length), 5000);
  }
  tabs.forEach((t, i) =>
    t.addEventListener('click', () => {
      auto = false;
      show(i);
      t.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }),
  );
  onView(root, (v) => {
    const was = inView;
    inView = v;
    if (v && !was) show(cur);
    if (!v) clearTimeout(timer);
  });
}

// ---------------- 05 report gauge ----------------
function report(reduced: boolean) {
  const items = $$('#card-lines li');
  if (!items.length) return;
  const total = items.reduce((s, li) => s + Number(li.dataset.v), 0);
  const score = $('#card-score')!;
  const stamp = $('#stamp')!;
  const ring = $<SVGCircleElement>('#g-fg')!;
  const st = { p: 0 };
  let stamped = false;
  const render = () => {
    const s = Math.round(100 - total * st.p);
    score.textContent = String(s);
    ring.style.strokeDashoffset = String(100 - s);
    ring.style.stroke = s > 75 ? '#c8f169' : s > 55 ? '#f2b544' : '#ff5a4d';
    items.forEach((li) => {
      const v = Math.round(Number(li.dataset.v) * st.p);
      li.querySelector('b')!.textContent = v ? `−${v}` : '0';
      li.classList.toggle('zero', v === 0);
      li.querySelector<HTMLElement>('.cl-bar i')!.style.width = `${(Number(li.dataset.v) * st.p * 100) / Number(li.dataset.max)}%`;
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
  } else
    ScrollTrigger.create({
      trigger: '.card',
      start: 'top 75%',
      once: true,
      onEnter: () => gsap.to(st, { p: 1, duration: 2.6, ease: 'power2.inOut', onUpdate: render }),
    });
}

// ---------------- promise ----------------
function promise() {
  const items = $$('.pm-grid li');
  const grid = $('.pm-grid');
  if (!grid) return;
  onView(grid, (v) => v && items.forEach((li, i) => setTimeout(() => li.classList.add('in'), i * 120)), 0.25);
}

// ---------------- 07 how to use ----------------
function useSteps(reduced: boolean) {
  if (reduced) return;
  $$('.use-step').forEach((step, i) =>
    gsap.from(step, { opacity: 0, y: 40, duration: 0.8, delay: (i % 2) * 0.12, ease: 'power3.out', scrollTrigger: { trigger: step, start: 'top 88%', once: true } }),
  );
  const fix = $('.use-fix');
  if (fix) gsap.from(fix, { opacity: 0, y: 30, duration: 0.8, ease: 'power3.out', scrollTrigger: { trigger: fix, start: 'top 90%', once: true } });
}

// ---------------- 08 FAQ chat ----------------
function chat(reduced: boolean) {
  const log = $('#chat-log');
  if (!log) return;
  const push = (cls: string, ...kids: (Node | string)[]) => {
    const m = el('div', { className: `msg ${cls}` }, ...kids);
    log.append(m);
    log.scrollTop = log.scrollHeight;
    return m;
  };
  let busy = false;
  $$<HTMLButtonElement>('#chat-qs button').forEach((b) =>
    b.addEventListener('click', () => {
      if (busy) return;
      busy = true;
      b.classList.add('asked');
      push('me', b.textContent ?? '');
      const answer = b.dataset.a ?? '';
      if (reduced) {
        push('bot', answer);
        busy = false;
        return;
      }
      const typing = push('typing bot', el('i'), el('i'), el('i'));
      setTimeout(
        () => {
          typing.remove();
          push('bot', answer);
          busy = false;
        },
        Math.min(1500, 600 + answer.length * 4),
      );
    }),
  );
}
