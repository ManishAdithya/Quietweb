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
import { initSections } from './sections';
import './sections.css';

gsap.registerPlugin(ScrollTrigger);
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (reduced) document.documentElement.classList.add('reduced');
const $ = <T extends Element = HTMLElement>(s: string, root: ParentNode = document) => root.querySelector(s) as T | null;
const $$ = <T extends Element = HTMLElement>(s: string, root: ParentNode = document) => [...root.querySelectorAll(s)] as T[];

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
  $$('.sec-head h2, .inst-head h2, .outro-big').forEach((h) =>
    gsap.from(h, { clipPath: 'inset(0 0 100% 0)', y: 30, duration: 1.1, ease: 'expo.out', scrollTrigger: { trigger: h, start: 'top 85%', once: true } }),
  );
  $$('.sec-head p, .footnote').forEach((p) => gsap.from(p, { opacity: 0, y: 14, duration: 0.8, scrollTrigger: { trigger: p, start: 'top 90%', once: true } }));
}

initInstall(reduced);

initSections(reduced, sample.domains.map(([d]) => d));

void document.fonts.ready.then(() => {
  heroIn();
  ScrollTrigger.refresh();
});
