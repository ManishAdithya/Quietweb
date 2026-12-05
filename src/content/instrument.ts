/**
 * QuietWeb main-world instrumentation (runs at document_start in every frame QuietWeb can access).
 *
 * Design rules:
 *  - Preserve behaviour: wrappers are Proxies around the original functions/getters, so
 *    return values, `this`, exceptions, `instanceof` and Function.prototype.toString are unchanged.
 *  - Never read or forward values: we count calls. We never capture canvas pixels, audio
 *    samples, GPU strings, device labels or any returned data.
 *  - Bounded cost: counters are plain integer increments; call-stack attribution is sampled
 *    (first few calls per API per flush) and disabled under heavy load.
 *  - Data leaves only via window.postMessage to QuietWeb's isolated-world bridge, which treats
 *    it as untrusted and validates it.
 */
(() => {
  const FLAG = Symbol.for('quietweb.instrumented');
  const g = globalThis as unknown as Record<symbol, boolean> & Window & typeof globalThis;
  if (g[FLAG]) return;
  try {
    Object.defineProperty(g, FLAG, { value: true, enumerable: false });
  } catch {
    return;
  }

  const MSG = '__quietweb_instr_v1';
  const counts: Record<string, number> = Object.create(null);
  const scripts: Record<string, string[]> = Object.create(null);
  const samples: Record<string, number> = Object.create(null);
  const extras: Record<string, number> = Object.create(null);
  const kinds = new Set<string>();
  const fonts = new Set<string>();
  const textCanvases = new WeakSet<object>();
  let callsThisSecond = 0;
  let windowStart = Date.now();
  let stacksEnabled = true;
  let dirty = false;

  const ownScript = (() => {
    try {
      const s = new Error().stack ?? '';
      const m = s.match(/(chrome-extension|moz-extension):\/\/[^/]+/);
      return m ? m[0] : 'chrome-extension://';
    } catch {
      return 'chrome-extension://';
    }
  })();
  const URL_RE = /(https?):\/\/([^/:\s)]+)/;

  function callerHost(): string | null {
    const stack = new Error().stack;
    if (!stack) return null;
    const lines = stack.split('\n');
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i]!;
      if (line.includes(ownScript)) continue;
      const m = URL_RE.exec(line);
      if (m) return m[2]!.toLowerCase();
    }
    return null;
  }

  function record(key: string): void {
    counts[key] = (counts[key] ?? 0) + 1;
    dirty = true;
    const now = Date.now();
    if (now - windowStart > 1000) {
      windowStart = now;
      callsThisSecond = 0;
    }
    if (++callsThisSecond > 20000) stacksEnabled = false; // heavy page: keep counting, stop sampling stacks
    if (stacksEnabled && (samples[key] ?? 0) < 3) {
      samples[key] = (samples[key] ?? 0) + 1;
      const h = callerHost();
      if (h) {
        const list = scripts[key] ?? (scripts[key] = []);
        if (!list.includes(h) && list.length < 6) list.push(h);
      }
    }
  }
  function bump(key: string, n = 1): void {
    extras[key] = (extras[key] ?? 0) + n;
    dirty = true;
  }

  function wrapMethod(target: object | undefined, prop: string, key: string, after?: (thisArg: unknown, args: unknown[], ret: unknown) => void): void {
    if (!target) return;
    try {
      const desc = Object.getOwnPropertyDescriptor(target, prop);
      if (!desc || typeof desc.value !== 'function' || !desc.configurable) return;
      const original = desc.value as (...a: unknown[]) => unknown;
      const proxy = new Proxy(original, {
        apply(fn, thisArg, args: unknown[]) {
          try {
            record(key);
          } catch {
            /* never break the page */
          }
          const ret = Reflect.apply(fn, thisArg, args);
          if (after) {
            try {
              after(thisArg, args, ret);
            } catch {
              /* ignore */
            }
          }
          return ret;
        },
      });
      Object.defineProperty(target, prop, { ...desc, value: proxy });
    } catch {
      /* frozen or exotic object: skip */
    }
  }

  function wrapGetter(target: object | undefined, prop: string, key: string): void {
    if (!target) return;
    try {
      const desc = Object.getOwnPropertyDescriptor(target, prop);
      if (!desc || typeof desc.get !== 'function' || !desc.configurable) return;
      const get = new Proxy(desc.get, {
        apply(fn, thisArg, args: unknown[]) {
          try {
            record(key);
          } catch {
            /* ignore */
          }
          return Reflect.apply(fn, thisArg, args);
        },
      });
      Object.defineProperty(target, prop, { ...desc, get });
    } catch {
      /* skip */
    }
  }

  function wrapConstructor(owner: Record<string, unknown>, prop: string, key: string, onConstruct?: () => void): void {
    try {
      const desc = Object.getOwnPropertyDescriptor(owner, prop);
      const Ctor = desc?.value as (new (...a: unknown[]) => object) | undefined;
      if (!desc || typeof Ctor !== 'function' || !desc.configurable) return;
      const proxy: typeof Ctor = new Proxy(Ctor, {
        construct(target, args: unknown[], newTarget): object {
          try {
            record(key);
            onConstruct?.();
          } catch {
            /* ignore */
          }
          return Reflect.construct(target, args, newTarget === proxy ? target : newTarget);
        },
      });
      Object.defineProperty(owner, prop, { ...desc, value: proxy });
    } catch {
      /* skip */
    }
  }

  const w = window as unknown as Record<string, { prototype: object } | undefined>;
  const proto = (name: string): object | undefined => w[name]?.prototype;

  // ---- Navigator & screen ----
  const NAV = proto('Navigator');
  for (const p of ['userAgent', 'platform', 'language', 'languages', 'hardwareConcurrency', 'deviceMemory', 'plugins', 'mimeTypes', 'maxTouchPoints', 'vendor', 'doNotTrack', 'webdriver', 'connection', 'pdfViewerEnabled', 'userAgentData'])
    wrapGetter(NAV, p, `navigator.${p}`);
  wrapMethod(NAV, 'getBattery', 'navigator.getBattery');
  wrapMethod(proto('NavigatorUAData'), 'getHighEntropyValues', 'uaData.getHighEntropyValues');
  wrapMethod(proto('StorageManager'), 'estimate', 'navigator.storage.estimate');
  wrapMethod(proto('Permissions'), 'query', 'permissions.query');
  const SCR = proto('Screen');
  for (const p of ['width', 'height', 'availWidth', 'availHeight', 'colorDepth', 'pixelDepth']) wrapGetter(SCR, p, `screen.${p}`);
  wrapGetter(window, 'devicePixelRatio', 'window.devicePixelRatio');

  // ---- Canvas ----
  const markText = (thisArg: unknown) => {
    const c = (thisArg as { canvas?: object }).canvas;
    if (c) textCanvases.add(c);
    bump('canvasTextDraws');
  };
  const readback = (canvas: object | undefined) => {
    bump('canvasReadbacks');
    if (canvas && textCanvases.has(canvas)) bump('canvasTextReadbacks');
  };
  const C2D = proto('CanvasRenderingContext2D');
  wrapMethod(C2D, 'fillText', 'canvas2d.fillText', (t) => markText(t));
  wrapMethod(C2D, 'strokeText', 'canvas2d.fillText', (t) => markText(t));
  wrapMethod(C2D, 'measureText', 'canvas2d.measureText', () => bump('measureText'));
  wrapMethod(C2D, 'isPointInPath', 'canvas2d.isPointInPath');
  wrapMethod(C2D, 'getImageData', 'canvas2d.getImageData', (t) => readback((t as { canvas?: object }).canvas));
  try {
    const fd = C2D && Object.getOwnPropertyDescriptor(C2D, 'font');
    if (fd?.set && fd.configurable) {
      const set = new Proxy(fd.set, {
        apply(fn, thisArg, args: unknown[]) {
          try {
            if (fonts.size < 500 && typeof args[0] === 'string') {
              fonts.add(args[0].slice(0, 120));
              extras.fontsDistinct = fonts.size;
              dirty = true;
            }
          } catch {
            /* ignore */
          }
          return Reflect.apply(fn, thisArg, args);
        },
      });
      Object.defineProperty(C2D, 'font', { ...fd, set });
    }
  } catch {
    /* ignore */
  }
  const CANVAS = proto('HTMLCanvasElement');
  wrapMethod(CANVAS, 'toDataURL', 'canvas.toDataURL', (t) => readback(t as object));
  wrapMethod(CANVAS, 'toBlob', 'canvas.toBlob', (t) => readback(t as object));

  // ---- WebGL ----
  for (const name of ['WebGLRenderingContext', 'WebGL2RenderingContext']) {
    const P = proto(name);
    wrapMethod(P, 'getParameter', 'webgl.getParameter', (_t, args) => {
      bump('webglParams');
      if (args[0] === 37445 || args[0] === 37446) bump('webglDebugInfo');
    });
    wrapMethod(P, 'getExtension', 'webgl.getExtension', (_t, args) => {
      if (args[0] === 'WEBGL_debug_renderer_info') bump('webglDebugInfo');
    });
    wrapMethod(P, 'getSupportedExtensions', 'webgl.getSupportedExtensions');
    wrapMethod(P, 'readPixels', 'webgl.readPixels');
  }

  // ---- Audio ----
  const W = window as unknown as Record<string, unknown>;
  wrapConstructor(W, 'OfflineAudioContext', 'audio.OfflineAudioContext', () => bump('offlineAudio'));
  wrapConstructor(W, 'AudioContext', 'audio.AudioContext');
  const BAC = proto('BaseAudioContext');
  wrapMethod(BAC, 'createOscillator', 'audio.createOscillator', () => bump('oscillators'));
  wrapMethod(BAC, 'createDynamicsCompressor', 'audio.createDynamicsCompressor', () => bump('compressors'));

  // ---- Fonts, time zone, voices ----
  wrapMethod(proto('FontFaceSet'), 'check', 'fonts.check', () => bump('fontChecks'));
  try {
    wrapMethod((Intl.DateTimeFormat as unknown as { prototype: object }).prototype, 'resolvedOptions', 'intl.resolvedOptions');
  } catch {
    /* ignore */
  }
  wrapMethod(Date.prototype, 'getTimezoneOffset', 'date.getTimezoneOffset');
  wrapMethod(proto('SpeechSynthesis'), 'getVoices', 'speech.getVoices');

  // ---- WebRTC ----
  wrapConstructor(W, 'RTCPeerConnection', 'webrtc.RTCPeerConnection', () => bump('rtcPeers'));
  const RTC = proto('RTCPeerConnection');
  wrapMethod(RTC, 'createDataChannel', 'webrtc.createDataChannel', () => bump('rtcDataChannels'));
  wrapMethod(RTC, 'createOffer', 'webrtc.createOffer', () => bump('rtcOffers'));

  // ---- Media devices & sensitive capabilities ----
  const MD = proto('MediaDevices');
  wrapMethod(MD, 'enumerateDevices', 'media.enumerateDevices');
  wrapMethod(MD, 'getUserMedia', 'media.getUserMedia', (_t, _a, ret) => {
    // Observe the outcome without changing the promise the page receives.
    (ret as Promise<MediaStream>)?.then?.(
      (stream) => {
        try {
          bump('mediaStreams');
          for (const t of stream.getTracks()) kinds.add(t.kind);
        } catch {
          /* ignore */
        }
      },
      () => undefined,
    );
  });
  wrapMethod(MD, 'getDisplayMedia', 'media.getDisplayMedia');
  const GEO = proto('Geolocation');
  const wrapGeo = (prop: string, key: string) => {
    try {
      const desc = GEO && Object.getOwnPropertyDescriptor(GEO, prop);
      if (!desc || typeof desc.value !== 'function' || !desc.configurable) return;
      const proxy = new Proxy(desc.value as (...a: unknown[]) => unknown, {
        apply(fn, thisArg, args: unknown[]) {
          try {
            record(key);
            const cb = args[0];
            if (typeof cb === 'function') {
              args = [
                function (this: unknown, ...a: unknown[]) {
                  try {
                    bump('geoDelivered');
                  } catch {
                    /* ignore */
                  }
                  return Reflect.apply(cb as (...x: unknown[]) => unknown, this, a);
                },
                ...args.slice(1),
              ];
            }
          } catch {
            /* ignore */
          }
          return Reflect.apply(fn, thisArg, args);
        },
      });
      Object.defineProperty(GEO, prop, { ...desc, value: proxy });
    } catch {
      /* ignore */
    }
  };
  wrapGeo('getCurrentPosition', 'geo.getCurrentPosition');
  wrapGeo('watchPosition', 'geo.watchPosition');
  const N = W.Notification as Record<string, unknown> | undefined;
  if (N) wrapMethod(N, 'requestPermission', 'notifications.requestPermission');
  const CLIP = proto('Clipboard');
  wrapMethod(CLIP, 'readText', 'clipboard.readText');
  wrapMethod(CLIP, 'read', 'clipboard.read');
  wrapMethod(CLIP, 'writeText', 'clipboard.writeText');

  // ---- flush ----
  const post = window.postMessage.bind(window);
  function flush(): void {
    if (!dirty) return;
    dirty = false;
    const d: Record<string, number> = {};
    for (const k in counts) {
      d[k] = counts[k]!;
      delete counts[k];
    }
    const s: Record<string, string[]> = {};
    for (const k in scripts) {
      s[k] = scripts[k]!;
      delete scripts[k];
    }
    for (const k in samples) delete samples[k];
    const x: Record<string, number> = {};
    for (const k in extras) {
      x[k] = extras[k]!;
      if (k !== 'fontsDistinct') delete extras[k];
    }
    try {
      post({ [MSG]: true, d, s, x, kinds: [...kinds] }, '*');
    } catch {
      /* ignore */
    }
  }
  setInterval(flush, 1000);
  addEventListener('pagehide', flush, true);
})();
