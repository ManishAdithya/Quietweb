import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/jetbrains-mono';
import './style.css';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { createScene } from './scene';

gsap.registerPlugin(ScrollTrigger);
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (reduced) document.documentElement.classList.add('reduced');
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const $$ = <T extends Element = HTMLElement>(s: string) => [...document.querySelectorAll(s)] as T[];

// ---------- smooth scroll ----------
const lenis = reduced ? null : new Lenis({ lerp: 0.09 });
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
    if (lenis) lenis.scrollTo(target as HTMLElement, { offset: -20 });
    else target.scrollIntoView();
  }),
);

// ---------- 3D scene ----------
const scene = createScene($<HTMLCanvasElement>('#scene')!, reduced);
window.addEventListener('pointermove', (e) => scene?.setPointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1));
const sceneCanvas = $<HTMLCanvasElement>('#scene')!;
ScrollTrigger.create({
  start: 0,
  end: 'max',
  onUpdate: () => {
    const p = scrollY / innerHeight;
    scene?.setScroll(p);
    // After the hero the core becomes a dim backdrop so it never competes with content.
    sceneCanvas.style.opacity = String(Math.max(0.14, 1 - Math.max(0, p - 0.35) * 1.4));
  },
});

// ---------- cursor ----------
const cursor = $('#cursor');
if (cursor && !reduced) {
  const xTo = gsap.quickTo(cursor, 'x', { duration: 0.35, ease: 'power3' });
  const yTo = gsap.quickTo(cursor, 'y', { duration: 0.35, ease: 'power3' });
  window.addEventListener('pointermove', (e) => {
    cursor.classList.add('on');
    xTo(e.clientX);
    yTo(e.clientY);
    cursor.classList.toggle('hover', !!(e.target as Element).closest('a,button,summary,.feature'));
  });
}

// ---------- intro ----------
function intro(): Promise<void> {
  const el = $('#intro');
  if (!el) return Promise.resolve();
  document.body.classList.add('locked');
  lenis?.stop();
  const word = $('.intro-word')!;
  const pct = $('#intro-pct')!;
  const status = $('#intro-status')!;
  const bar = $('#intro-bar')!;
  const msgs = ['initialising privacy core', 'loading 4,034 tracker signatures', 'arming fingerprint sensors', 'shield online'];
  const state = { p: 0 };
  return new Promise((resolve) => {
    const tl = gsap.timeline({
      onComplete: () => {
        el.remove();
        document.body.classList.remove('locked');
        lenis?.start();
        resolve();
      },
    });
    tl.to('.intro-eye .lid', { strokeDashoffset: 0, duration: reduced ? 0.01 : 1.1, ease: 'power2.inOut' })
      .to('.intro-eye .iris', { opacity: 1, scale: 1, duration: 0.4, startAt: { scale: 0.3 } }, '-=0.4')
      .to('.intro-eye .pupil', { opacity: 1, duration: 0.3 }, '<0.1')
      .to(state, {
        p: 100,
        duration: reduced ? 0.01 : 1.6,
        ease: 'power1.inOut',
        onUpdate: () => {
          const v = Math.round(state.p);
          pct.textContent = String(v).padStart(3, '0');
          word.style.setProperty('--p', `${v}%`);
          bar.style.width = `${v}%`;
          status.textContent = msgs[Math.min(msgs.length - 1, Math.floor(v / 26))];
        },
      }, 0.2)
      .to('.intro-eye .pupil', { scale: 0.2, transformOrigin: '100px 60px', duration: 0.25, yoyo: true, repeat: 1 })
      .to('.intro-core', { scale: 1.6, opacity: 0, filter: 'blur(10px)', duration: 0.7, ease: 'power3.in' })
      .to('.intro-grid', { opacity: 0, duration: 0.4 }, '<')
      .set(el, { background: 'transparent' })
      .to('.intro-shutter.top', { yPercent: -100, duration: 0.9, ease: 'expo.inOut' })
      .to('.intro-shutter.bottom', { yPercent: 100, duration: 0.9, ease: 'expo.inOut' }, '<')
      .add(() => scene?.burst(), '<0.2');
  });
}

function heroIn() {
  gsap.from('.hero-title .word', { yPercent: 110, rotate: 4, duration: 1.1, ease: 'expo.out', stagger: 0.1 });
  gsap.from(['.hero .eyebrow', '.lead', '.cta', '.hero-stats', '.nav'], { y: 24, opacity: 0, duration: 0.9, ease: 'power3.out', stagger: 0.08, delay: 0.2 });
  gsap.from('.hud-label', { scale: 0.6, opacity: 0, duration: 0.7, ease: 'back.out(2)', stagger: 0.15, delay: 0.6 });
  $$('[data-count]').forEach((el) => {
    const n = Number(el.dataset.count);
    const o = { v: 0 };
    gsap.to(o, { v: n, duration: 2, ease: 'power2.out', delay: 0.4, onUpdate: () => (el.textContent = Math.round(o.v).toLocaleString() + (el.dataset.suffix ?? '')) });
  });
}

// ---------- reveals + tilt ----------
function reveals() {
  ScrollTrigger.batch('.reveal', { start: 'top 88%', onEnter: (b) => gsap.to(b, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out', stagger: 0.08, overwrite: true }) });
  if (reduced) return;
  $$('.tilt').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      card.style.setProperty('--ry', `${(x - 0.5) * 14}deg`);
      card.style.setProperty('--rx', `${(0.5 - y) * 12}deg`);
      card.style.setProperty('--mx', `${x * 100}%`);
      card.style.setProperty('--my', `${y * 100}%`);
    });
    card.addEventListener('pointerleave', () => {
      card.style.setProperty('--rx', '0deg');
      card.style.setProperty('--ry', '0deg');
    });
  });
  gsap.to('.marquee-track', { xPercent: -8, ease: 'none', scrollTrigger: { trigger: '.marquee', scrub: true } });
}

// ---------- local exposure scan (nothing leaves the page) ----------
function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0').toUpperCase();
}
type Row = [label: string, value: string, risk: 'high' | 'med' | 'low', bits: number];
function collect(): Row[] {
  const n = navigator as Navigator & { deviceMemory?: number; userAgentData?: { brands: { brand: string; version: string }[]; platform: string } };
  const rows: Row[] = [];
  const brands = n.userAgentData?.brands.filter((b) => !/not.?a.?brand/i.test(b.brand)).map((b) => `${b.brand} ${b.version}`).join(', ');
  rows.push(['Browser', brands || n.userAgent.slice(0, 60), 'med', 3]);
  rows.push(['Platform', n.userAgentData?.platform || n.platform || 'unknown', 'low', 2]);
  rows.push(['Languages', (n.languages ?? [n.language]).join(', '), 'med', 4]);
  rows.push(['Time zone', Intl.DateTimeFormat().resolvedOptions().timeZone, 'med', 4]);
  rows.push(['Screen', `${screen.width}×${screen.height} @${devicePixelRatio}x, ${screen.colorDepth}-bit`, 'med', 5]);
  rows.push(['CPU cores', String(n.hardwareConcurrency ?? 'hidden'), 'low', 2]);
  rows.push(['Memory', n.deviceMemory ? `${n.deviceMemory} GB (bucketed)` : 'hidden', 'low', 1]);
  rows.push(['Touch points', String(n.maxTouchPoints), 'low', 1]);
  let gpu = 'unavailable';
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    if (gl && ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  } catch { /* blocked */ }
  rows.push(['GPU (WebGL)', gpu, gpu === 'unavailable' ? 'low' : 'high', gpu === 'unavailable' ? 0 : 7]);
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
    x.fillText('QuietWeb ⌁ canvas 😃', 4, 22);
    canvasId = fnv(c.toDataURL());
  } catch { /* blocked */ }
  rows.push(['Canvas hash', canvasId, canvasId === 'blocked' ? 'low' : 'high', canvasId === 'blocked' ? 0 : 8]);
  const fonts = ['Segoe UI', 'Calibri', 'Helvetica Neue', 'Ubuntu', 'Roboto', 'Menlo', 'Consolas', 'Comic Sans MS', 'Georgia', 'Noto Sans', 'Cambria', 'Futura'];
  const found = fonts.filter((f) => document.fonts.check(`12px "${f}"`));
  rows.push(['Fonts detected', `${found.length}/${fonts.length}: ${found.slice(0, 4).join(', ')}${found.length > 4 ? '…' : ''}`, 'med', 4]);
  rows.push(['Cookies', n.cookieEnabled ? 'enabled' : 'disabled', 'low', 0]);
  const gpc = (n as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl;
  rows.push(['Privacy signals', `DNT: ${n.doNotTrack ?? 'unset'} · GPC: ${gpc ? 'on' : 'off'}`, 'low', 1]);
  rows.push(['PDF viewer', n.pdfViewerEnabled ? 'built-in' : 'none', 'low', 1]);
  return rows;
}
function scan() {
  const body = $('#term-body');
  if (!body) return;
  const rows = collect();
  body.replaceChildren();
  rows.forEach(([k, v, r], i) => {
    const row = document.createElement('div');
    row.className = 'row';
    const ks = Object.assign(document.createElement('span'), { className: 'k', textContent: k });
    const vs = Object.assign(document.createElement('span'), { className: 'v', textContent: v, title: v });
    const rs = Object.assign(document.createElement('span'), { className: `r ${r}`, textContent: r === 'med' ? 'medium' : r });
    row.append(ks, vs, rs);
    body.append(row);
    setTimeout(() => row.classList.add('in'), reduced ? 0 : 60 * i);
  });
  const bits = rows.reduce((s, r) => s + r[3], 0);
  setTimeout(() => {
    $('#entropy-bar')!.style.width = `${Math.min(100, (bits / 50) * 100)}%`;
    const id = fnv(rows.map((r) => r[1]).join('|'));
    const el = $('#fp-hash')!;
    let k = 0;
    const iv = setInterval(() => {
      el.textContent = k++ < 14 ? fnv(String(Math.random())).slice(0, 8) : id;
      if (k > 14) clearInterval(iv);
    }, 50);
  }, reduced ? 0 : 60 * rows.length);
}

// ---------- tracking-network illustration (pinned, scroll-driven) ----------
type GNode = { x: number; y: number; r: number; kind: 'site' | 'tracker' | 'fp' | 'ok' | 'unknown'; parent: number; at: number; label: string };
function graph() {
  const canvas = $<HTMLCanvasElement>('#graph-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d')!;
  const COL = { site: '#22d3ee', tracker: '#ff4d6d', fp: '#a78bfa', ok: '#34d399', unknown: '#64748b' } as const;
  const nodes: GNode[] = [{ x: 0, y: 0, r: 16, kind: 'site', parent: -1, at: 0, label: 'news.example' }];
  const l1: [GNode['kind'], string][] = [['ok', 'cdn'], ['tracker', 'adnet'], ['tracker', 'metrics'], ['fp', 'fp-vendor'], ['tracker', 'social'], ['ok', 'payments'], ['unknown', 'widgets'], ['tracker', 'tagmgr']];
  l1.forEach(([kind, label], i) => {
    const a = (i / l1.length) * Math.PI * 2;
    nodes.push({ x: Math.cos(a) * 0.32, y: Math.sin(a) * 0.32, r: 9, kind, parent: 0, at: 0.08 + i * 0.035, label });
  });
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 1; i <= l1.length; i++) {
    const p = nodes[i];
    if (p.kind !== 'tracker' && p.kind !== 'fp') continue;
    const kids = 2 + Math.floor(rnd() * 2);
    for (let k = 0; k < kids; k++) {
      const a = Math.atan2(p.y, p.x) + (k - (kids - 1) / 2) * 0.5;
      nodes.push({ x: p.x + Math.cos(a) * 0.2, y: p.y + Math.sin(a) * 0.2, r: 5, kind: rnd() < 0.2 ? 'fp' : 'tracker', parent: i, at: 0.38 + rnd() * 0.22, label: '' });
    }
  }
  const total = nodes.length - 1;
  $('#graph-title')!.innerHTML = `One page. <span class="grad">${total} third parties.</span>`;
  let progress = 0;
  const resize = () => {
    const r = canvas.getBoundingClientRect();
    canvas.width = r.width * devicePixelRatio;
    canvas.height = r.height * devicePixelRatio;
  };
  resize();
  addEventListener('resize', resize);
  const draw = (t: number) => {
    requestAnimationFrame(draw);
    const W = canvas.width;
    const H = canvas.height;
    const S = Math.min(W, H) * 1.15;
    ctx.clearRect(0, 0, W, H);
    const prot = Math.min(1, Math.max(0, (progress - 0.7) / 0.15));
    const pos = (n: GNode, i: number) => [W / 2 + (n.x + Math.sin(t / 1400 + i) * 0.006) * S, H / 2 + (n.y + Math.cos(t / 1700 + i * 2) * 0.006) * S] as const;
    nodes.forEach((n, i) => {
      if (n.parent < 0) return;
      const vis = Math.min(1, Math.max(0, (progress - n.at) / 0.05));
      if (!vis) return;
      const bad = n.kind === 'tracker' || n.kind === 'fp';
      const fade = bad ? 1 - prot * 0.85 : 1;
      const [x, y] = pos(n, i);
      const [px, py] = pos(nodes[n.parent], n.parent);
      ctx.strokeStyle = COL[n.kind] + '66';
      ctx.globalAlpha = vis * fade;
      ctx.lineWidth = devicePixelRatio;
      ctx.setLineDash(bad && prot > 0 ? [4 * devicePixelRatio, 4 * devicePixelRatio] : []);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(x, y);
      ctx.stroke();
      // travelling packet
      if (!(bad && prot > 0.5)) {
        const k = ((t / 1200 + i * 0.37) % 1);
        ctx.fillStyle = COL[n.kind];
        ctx.beginPath();
        ctx.arc(px + (x - px) * k, py + (y - py) * k, 1.6 * devicePixelRatio, 0, 7);
        ctx.fill();
      }
    });
    ctx.setLineDash([]);
    nodes.forEach((n, i) => {
      const vis = n.parent < 0 ? 1 : Math.min(1, Math.max(0, (progress - n.at) / 0.05));
      if (!vis) return;
      const bad = n.kind === 'tracker' || n.kind === 'fp';
      const [x, y] = pos(n, i);
      const r = n.r * devicePixelRatio * (0.4 + 0.6 * vis);
      ctx.globalAlpha = vis * (bad ? 1 - prot * 0.7 : 1);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3);
      g.addColorStop(0, COL[n.kind] + '55');
      g.addColorStop(1, COL[n.kind] + '00');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r * 3, 0, 7);
      ctx.fill();
      ctx.fillStyle = COL[n.kind];
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      ctx.fill();
      if (bad && prot > 0) {
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2 * devicePixelRatio;
        ctx.beginPath();
        ctx.moveTo(x - r * 1.4, y - r * 1.4);
        ctx.lineTo(x + r * 1.4, y + r * 1.4);
        ctx.stroke();
      }
      if (n.label) {
        ctx.globalAlpha = vis * 0.85;
        ctx.fillStyle = '#cdd6e8';
        ctx.font = `${11 * devicePixelRatio}px JetBrains Mono Variable, monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(n.label, x, y + r + 16 * devicePixelRatio);
      }
    });
    ctx.globalAlpha = 1;
  };
  requestAnimationFrame(draw);
  const steps = $$('.gstep');
  const badge = $('#graph-badge')!;
  const sub = $('#graph-sub')!;
  const mm = gsap.matchMedia();
  const setP = (p: number) => {
    progress = p;
    const s = p < 0.3 ? 0 : p < 0.7 ? 1 : 2;
    steps.forEach((el, i) => el.classList.toggle('on', i === s));
    badge.classList.toggle('on', p > 0.75);
    badge.textContent = p > 0.75 ? 'protection on' : 'protection off';
    sub.textContent = p > 0.75 ? 'Tracker and fingerprinting requests are blocked at the network layer. The CDN, payments and the page itself keep working.' : 'Each node is a service your browser contacted. Lines are who-loaded-whom. Red is tracking.';
  };
  mm.add('(min-width: 961px)', () => {
    ScrollTrigger.create({ trigger: '.graph-section', start: 'top top', end: '+=200%', pin: '.graph-pin', scrub: true, onUpdate: (st) => setP(st.progress) });
  });
  mm.add('(max-width: 960px)', () => {
    ScrollTrigger.create({ trigger: '.graph-section', start: 'top 70%', end: 'bottom 30%', scrub: true, onUpdate: (st) => setP(st.progress) });
  });
  if (reduced) setP(0.5);
}

// ---------- score ----------
function score() {
  const arc = $<SVGCircleElement>('#score-arc')!;
  const num = $('#score-num')!;
  const band = $('#score-band')!;
  const items = $$('#factors li');
  const C = 2 * Math.PI * 84;
  const total = items.reduce((s, li) => s + Number(li.dataset.v), 0);
  const st = { p: 0 };
  const render = () => {
    const sc = Math.round(100 - total * st.p);
    num.textContent = String(sc);
    arc.style.strokeDashoffset = String(C * (1 - sc / 100));
    band.textContent = st.p < 0.05 ? 'analysing…' : sc >= 85 ? 'low exposure' : sc >= 65 ? 'moderate exposure' : sc >= 40 ? 'elevated exposure' : 'high exposure';
    items.forEach((li) => {
      const v = Number(li.dataset.v) * st.p;
      li.querySelector<HTMLElement>('i b')!.style.width = `${(v / Number(li.dataset.max)) * 100}%`;
      li.querySelector('em')!.textContent = `−${Math.round(v)}`;
    });
  };
  render();
  gsap.to(st, { p: 1, ease: 'none', onUpdate: render, scrollTrigger: { trigger: '.score-wrap', start: 'top 75%', end: 'bottom 55%', scrub: reduced ? false : 0.6 } });
}

// ---------- boot ----------
reveals();
scan();
$('#rescan')?.addEventListener('click', scan);
graph();
score();
void intro().then(() => {
  heroIn();
  ScrollTrigger.refresh();
});
