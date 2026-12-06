/**
 * Section 06: an interactive installer. Three step tabs on the left drive a mock
 * Chrome window on the right that acts each step out (unzip, developer mode, load unpacked).
 * Autoplays while in view; clicking a step takes over.
 */
type Waypoint = { at: number; sel?: string; fx?: number; fy?: number; click?: boolean };

const STEP_MS = 6500;
const TITLES = ['Unzip it', "Open Chrome's extensions page", 'Load the folder'];
const OMNI = ['Downloads', 'chrome://extensions', 'chrome://extensions'];
const PATHS: Waypoint[][] = [
  [{ at: 0, fx: 0.75, fy: 0.8 }, { at: 900, sel: '.zip .f-ic' }, { at: 1000, sel: '.zip .f-ic', click: true }, { at: 1800, sel: '.ctx .hl' }, { at: 1900, sel: '.ctx .hl', click: true }, { at: 3300, sel: '.folder .f-ic' }],
  [{ at: 0, fx: 0.5, fy: 0.75 }, { at: 1900, sel: '.dev .tg' }, { at: 2050, sel: '.dev .tg', click: true }, { at: 3300, fx: 0.62, fy: 0.62 }],
  [{ at: 0, fx: 0.6, fy: 0.75 }, { at: 800, sel: '.load' }, { at: 900, sel: '.load', click: true }, { at: 2150, sel: '.pk-btn' }, { at: 2300, sel: '.pk-btn', click: true }, { at: 3300, sel: '.card-x.qw' }],
];

export function initInstall(reduced: boolean) {
  const stage = document.querySelector<HTMLElement>('#stage');
  const list = document.querySelector<HTMLElement>('#isteps');
  if (!stage || !list) return;
  const body = stage.querySelector<HTMLElement>('.win-body')!;
  const cursor = stage.querySelector<SVGElement>('.cursor')!;
  const omni = stage.querySelector<HTMLElement>('#omni')!;
  const cap = stage.querySelector<HTMLElement>('#stage-cap')!;
  const playBtn = stage.querySelector<HTMLButtonElement>('#stage-play')!;
  const items = [...list.querySelectorAll<HTMLElement>('.istep')];

  let step = 1;
  let auto = !reduced;
  let inView = false;
  let timer = 0;
  let typer = 0;
  let cursorAnim: Animation | null = null;
  list.style.setProperty('--dur', `${STEP_MS}ms`);

  function point(w: Waypoint) {
    const b = body.getBoundingClientRect();
    if (w.sel) {
      const r = stage!.querySelector(w.sel)?.getBoundingClientRect();
      if (r && r.width) return { x: r.left - b.left + r.width * 0.55, y: r.top - b.top + r.height * 0.55 };
    }
    return { x: b.width * (w.fx ?? 0.5), y: b.height * (w.fy ?? 0.5) };
  }

  function moveCursor(n: number) {
    cursorAnim?.cancel();
    if (reduced) {
      cursor.style.display = 'none';
      return;
    }
    const path = PATHS[n - 1]!;
    const total = path[path.length - 1]!.at;
    const frames = path.map((w) => {
      const p = point(w);
      return { offset: w.at / total, transform: `translate(${p.x}px, ${p.y}px) scale(${w.click ? 0.75 : 1})` };
    });
    cursorAnim = cursor.animate(frames, { duration: total, easing: 'ease-in-out', fill: 'forwards' });
  }

  function typeOmni(n: number) {
    clearInterval(typer);
    const text = OMNI[n - 1]!;
    if (n !== 2 || reduced) {
      omni.textContent = text;
      return;
    }
    let i = 0;
    omni.textContent = '';
    typer = window.setInterval(() => {
      omni.textContent = text.slice(0, ++i);
      if (i >= text.length) clearInterval(typer);
    }, 60);
  }

  function show(n: number) {
    step = n;
    stage!.dataset.step = String(n);
    stage!.classList.remove('play');
    void stage!.offsetWidth; // restart CSS timelines
    stage!.classList.add('play');
    items.forEach((li) => {
      const on = li.dataset.step === String(n);
      li.classList.toggle('on', on);
      li.querySelector('.istep-btn')!.setAttribute('aria-expanded', String(on));
      // restart the progress bar
      const bar = li.querySelector<HTMLElement>('.bar i')!;
      bar.style.animation = 'none';
      void bar.offsetWidth;
      bar.style.animation = '';
    });
    cap.textContent = `Step ${n} of 3 · ${TITLES[n - 1]}`;
    typeOmni(n);
    requestAnimationFrame(() => moveCursor(n));
    schedule();
  }

  function schedule() {
    clearTimeout(timer);
    list!.classList.toggle('auto', auto);
    playBtn.textContent = auto ? 'Pause' : 'Play';
    if (auto && inView) timer = window.setTimeout(() => show((step % 3) + 1), STEP_MS);
  }

  items.forEach((li) =>
    li.querySelector('.istep-btn')!.addEventListener('click', () => {
      auto = false;
      show(Number(li.dataset.step));
    }),
  );
  playBtn.addEventListener('click', () => {
    auto = !auto;
    if (auto) show(step);
    else schedule();
  });

  const copy = document.querySelector<HTMLButtonElement>('#copy-url');
  copy?.addEventListener('click', () => {
    void navigator.clipboard?.writeText('chrome://extensions').then(() => {
      copy.classList.add('done');
      copy.querySelector('span')!.textContent = 'Copied';
      setTimeout(() => {
        copy.classList.remove('done');
        copy.querySelector('span')!.textContent = 'Copy';
      }, 1800);
    });
  });

  new IntersectionObserver(
    ([e]) => {
      const was = inView;
      inView = !!e?.isIntersecting;
      if (inView && !was) show(step);
      else if (!inView) clearTimeout(timer);
    },
    { threshold: 0.35 },
  ).observe(stage);
  addEventListener('resize', () => moveCursor(step));
  show(1);
}
