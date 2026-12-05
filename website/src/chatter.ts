/**
 * Hero "chatter": real tracker domains drifting in the dark at different depths.
 * Some light up as they "ping". The cursor is a quiet zone that silences everything
 * inside it; quiet mode silences the whole field in a wave from the centre.
 */

interface Word {
  text: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  w: number;
  phase: number;
  ping: number;
  quiet: number;
}

export interface Chatter {
  setQuiet(on: boolean): void;
}

const SIGNAL = [77, 124, 255];
const WHITE = [245, 243, 238];
const GREY = [110, 108, 102];

export function createChatter(canvas: HTMLCanvasElement, overlay: HTMLCanvasElement, domains: string[], reduced: boolean): Chatter {
  const ctx = canvas.getContext('2d')!;
  const octx = overlay.getContext('2d')!;
  let W = 0;
  let H = 0;
  let dpr = 1;
  const words: Word[] = [];
  const pointer = { x: -9999, y: -9999, tx: -9999, ty: -9999, inside: false, px: 0, py: 0 };
  let quietTarget = 0;
  let quietT = 0;
  let running = true;
  let visible = true;
  let last = performance.now();
  const LENS = () => Math.max(110, Math.min(W, H) * 0.16);

  const font = (z: number) => `${Math.round(9 + z * 11)}px "JetBrains Mono Variable", ui-monospace, monospace`;

  function layout() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = r.width;
    H = r.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    overlay.width = canvas.width;
    overlay.height = canvas.height;
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.min(domains.length, Math.round((W * H) / (reduced ? 14000 : 8500)));
    words.length = 0;
    for (let i = 0; i < count; i++) {
      const z = Math.pow(Math.random(), 1.6) * 0.85 + 0.15;
      ctx.font = font(z);
      const text = domains[i]!;
      words.push({
        text,
        x: Math.random() * W,
        y: Math.random() * H,
        z,
        vx: (Math.random() - 0.5) * 10 * z,
        vy: (Math.random() - 0.5) * 4 * z,
        w: ctx.measureText(text).width,
        phase: Math.random() * Math.PI * 2,
        ping: 0,
        quiet: 0,
      });
    }
    words.sort((a, b) => a.z - b.z);
  }

  function frame(now: number) {
    if (!running) return;
    requestAnimationFrame(frame);
    if (!visible) return;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    draw(now / 1000, reduced ? 0 : dt);
  }

  function draw(t: number, dt: number) {
    quietT += (quietTarget - quietT) * Math.min(1, dt * 1.6 || (reduced ? 1 : 0));
    pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 12 || 1);
    pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 12 || 1);
    pointer.px += ((pointer.inside ? (pointer.tx / W) * 2 - 1 : 0) - pointer.px) * Math.min(1, dt * 3 || 1);
    pointer.py += ((pointer.inside ? (pointer.ty / H) * 2 - 1 : 0) - pointer.py) * Math.min(1, dt * 3 || 1);

    ctx.clearRect(0, 0, W, H);
    octx.clearRect(0, 0, W, H);
    const cx = W / 2;
    const cy = H / 2;
    const maxD = Math.hypot(cx, cy);
    const lens = LENS();
    const calm = 1 - quietT * 0.92;
    ctx.textBaseline = 'middle';

    for (const w of words) {
      // drift + chatter jitter
      w.x += w.vx * dt * calm;
      w.y += w.vy * dt * calm;
      if (w.x < -w.w - 20) w.x = W + 10;
      else if (w.x > W + 20) w.x = -w.w - 10;
      if (w.y < -20) w.y = H + 20;
      else if (w.y > H + 20) w.y = -20;
      const jitter = Math.sin(t * (3 + w.z * 5) + w.phase) * 1.4 * w.z * calm;
      const x = w.x + jitter - pointer.px * 18 * w.z;
      const y = w.y - pointer.py * 10 * w.z;

      // quiet amount: global wave + cursor lens
      const wave = quietT > 0 ? Math.min(1, Math.max(0, (quietT * maxD * 1.25 - Math.hypot(x - cx, y - cy)) / 140)) : 0;
      const dl = pointer.inside ? Math.hypot(x + w.w / 2 - pointer.x, y - pointer.y) : 1e9;
      const lensQ = dl < lens ? 1 - Math.pow(dl / lens, 3) : 0;
      const target = Math.max(wave, lensQ);
      w.quiet += (target - w.quiet) * Math.min(1, dt * 8 || 1);

      // pings
      if (w.ping > 0) w.ping = Math.max(0, w.ping - dt * 0.8);
      else if (!reduced && quietT < 0.5 && Math.random() < dt * 0.05 * w.z) w.ping = 1;

      const baseA = 0.05 + w.z * 0.3;
      const p = w.ping * (1 - w.quiet);
      const col = p > 0.01 ? SIGNAL.map((s, i) => s * p + WHITE[i]! * (1 - p)) : w.quiet > 0.5 ? GREY : WHITE;
      const alpha = Math.max(0.05, (baseA + p * 0.5) * (1 - w.quiet * 0.78));
      ctx.font = font(w.z);
      ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${alpha})`;
      ctx.fillText(w.text, x, y);
      if (w.quiet > 0.05) {
        ctx.strokeStyle = `rgba(200,241,105,${w.quiet * (0.35 + w.z * 0.5)})`;
        ctx.lineWidth = 1 + w.z;
        ctx.beginPath();
        ctx.moveTo(x - 2, y);
        ctx.lineTo(x - 2 + (w.w + 4) * Math.min(1, w.quiet * 1.15), y);
        ctx.stroke();
      }
      if (p > 0.6) {
        ctx.fillStyle = `rgba(77,124,255,${(p - 0.6) * 2})`;
        ctx.fillRect(x - 10, y - 2, 4, 4);
      }
    }

    // the quiet-zone lens, drawn on a layer above the hero text so it is visible everywhere
    if (pointer.inside && quietT < 0.98) {
      const o = octx;
      o.strokeStyle = 'rgba(200,241,105,.75)';
      o.lineWidth = 1.25;
      o.setLineDash([3, 5]);
      o.beginPath();
      o.arc(pointer.x, pointer.y, lens, 0, Math.PI * 2);
      o.stroke();
      o.setLineDash([]);
      o.fillStyle = 'rgba(200,241,105,.9)';
      o.font = '11px "JetBrains Mono Variable", monospace';
      o.textAlign = 'center';
      o.textBaseline = 'middle';
      o.fillText('QUIET ZONE', pointer.x, pointer.y + lens + 16);
      o.beginPath();
      o.arc(pointer.x, pointer.y, 3, 0, Math.PI * 2);
      o.fill();
    }
  }

  const move = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    pointer.tx = e.clientX - r.left;
    pointer.ty = e.clientY - r.top;
    if (!pointer.inside) {
      pointer.x = pointer.tx;
      pointer.y = pointer.ty;
    }
    pointer.inside = pointer.ty >= 0 && pointer.ty <= r.height;
    if (reduced) draw(0, 0);
  };
  window.addEventListener('pointermove', move, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => (pointer.inside = false));

  const io = new IntersectionObserver(([e]) => (visible = !!e?.isIntersecting));
  io.observe(canvas);
  document.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (running) {
      last = performance.now();
      requestAnimationFrame(frame);
    }
  });
  let rt = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = window.setTimeout(() => {
      layout();
      if (reduced) draw(0, 0);
    }, 150);
  });

  void document.fonts.ready.then(() => {
    layout();
    if (reduced) draw(0, 0);
    else requestAnimationFrame(frame);
  });

  return {
    setQuiet(on) {
      quietTarget = on ? 1 : 0;
      if (reduced) {
        quietT = quietTarget;
        for (const w of words) w.quiet = quietTarget;
        draw(0, 0);
      }
    },
  };
}
