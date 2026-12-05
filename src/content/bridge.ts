/**
 * QuietWeb isolated-world bridge. Receives counters from the main-world instrumentation,
 * aggregates and rate-limits them, and forwards them to the background. Also reports
 * permission states for the top-level document.
 *
 * Trust model: anything arriving via window.postMessage may have been forged by the page.
 * It is accepted only from this same window, shape-checked, clamped, and it can only ever
 * describe the page itself. The background re-validates everything with zod. No privileged
 * operation is reachable from here.
 */
(() => {
  const G = globalThis as unknown as Record<string, boolean>;
  if (G.__quietwebBridge) return;
  G.__quietwebBridge = true;

  const MSG = '__quietweb_instr_v1';
  const KEY_RE = /^[a-zA-Z0-9.]{1,64}$/;
  const HOST_RE = /^[a-z0-9.-]{1,253}$/;
  const isTop = window === window.top;

  let d: Record<string, number> = {};
  let s: Record<string, string[]> = {};
  let x: Record<string, number> = {};
  let kinds = new Set<string>();
  let pending = false;
  let dropped = 0;
  let received = 0;
  let windowStart = Date.now();

  const send = (msg: unknown) => {
    try {
      chrome.runtime.sendMessage(msg).catch(() => undefined);
    } catch {
      /* extension reloaded / context invalidated */
    }
  };

  window.addEventListener(
    'message',
    (ev: MessageEvent) => {
      if (ev.source !== window) return;
      const data = ev.data as Record<string, unknown> | null;
      if (!data || typeof data !== 'object' || data[MSG] !== true) return;
      const now = Date.now();
      if (now - windowStart > 1000) {
        windowStart = now;
        received = 0;
      }
      if (++received > 10) {
        dropped++;
        return;
      }
      const dd = data.d as Record<string, unknown>;
      const ss = data.s as Record<string, unknown>;
      const xx = data.x as Record<string, unknown>;
      if (dd && typeof dd === 'object')
        for (const [k, v] of Object.entries(dd).slice(0, 80))
          if (KEY_RE.test(k) && typeof v === 'number' && v > 0 && v < 1e7) d[k] = Math.min((d[k] ?? 0) + Math.floor(v), 1e7);
      if (ss && typeof ss === 'object')
        for (const [k, v] of Object.entries(ss).slice(0, 80)) {
          if (!KEY_RE.test(k) || !Array.isArray(v)) continue;
          const list = s[k] ?? (s[k] = []);
          for (const h of v.slice(0, 6)) if (typeof h === 'string' && HOST_RE.test(h) && !list.includes(h) && list.length < 6) list.push(h);
        }
      if (xx && typeof xx === 'object')
        for (const [k, v] of Object.entries(xx).slice(0, 32))
          if (/^[a-zA-Z]{1,32}$/.test(k) && typeof v === 'number' && v > 0 && v < 1e7)
            x[k] = k === 'fontsDistinct' ? Math.max(x[k] ?? 0, Math.floor(v)) : Math.min((x[k] ?? 0) + Math.floor(v), 1e7);
      if (Array.isArray(data.kinds)) for (const k of data.kinds.slice(0, 2)) if (k === 'audio' || k === 'video') kinds.add(k);
      pending = true;
    },
    true,
  );

  setInterval(() => {
    if (!pending) return;
    pending = false;
    const batch = { d, s, x, kinds: [...kinds] };
    d = {};
    s = {};
    x = {};
    kinds = new Set();
    send({ t: 'cs:fp', batch, dropped: dropped || undefined });
    dropped = 0;
  }, 1500);

  send({ t: 'cs:hello', top: isTop });

  // ---- permissions (top-level document only) ----
  if (!isTop) return;
  const NAMES = ['camera', 'microphone', 'geolocation', 'notifications', 'clipboard-read', 'clipboard-write', 'persistent-storage', 'midi', 'screen-wake-lock', 'local-fonts', 'storage-access', 'window-management'] as const;
  const POLICY: Partial<Record<(typeof NAMES)[number], string>> = {
    camera: 'camera',
    microphone: 'microphone',
    geolocation: 'geolocation',
    'clipboard-read': 'clipboard-read',
    'clipboard-write': 'clipboard-write',
    midi: 'midi',
    'screen-wake-lock': 'screen-wake-lock',
    'local-fonts': 'local-fonts',
    'storage-access': 'storage-access',
    'window-management': 'window-management',
  };
  const nav = navigator as Navigator & { clipboard?: unknown; mediaDevices?: unknown; requestMIDIAccess?: unknown; wakeLock?: unknown };
  const available = {
    camera: !!nav.mediaDevices,
    microphone: !!nav.mediaDevices,
    geolocation: 'geolocation' in navigator,
    notifications: 'Notification' in window,
    'clipboard-read': !!nav.clipboard,
    'clipboard-write': !!nav.clipboard,
    'persistent-storage': !!navigator.storage?.persist,
    midi: typeof nav.requestMIDIAccess === 'function',
    'screen-wake-lock': !!nav.wakeLock,
    'local-fonts': 'queryLocalFonts' in window,
    'storage-access': 'requestStorageAccess' in document,
    'window-management': 'getScreenDetails' in window,
  };
  const states: Record<string, string> = {};
  const policyState: Record<string, boolean | null> = {};
  const doc = document as Document & { permissionsPolicy?: { allowsFeature(f: string): boolean }; featurePolicy?: { allowsFeature(f: string): boolean } };

  async function query(): Promise<void> {
    const pp = doc.permissionsPolicy ?? doc.featurePolicy;
    for (const name of NAMES) {
      const feature = POLICY[name];
      try {
        policyState[name] = pp && feature ? pp.allowsFeature(feature) : null;
      } catch {
        policyState[name] = null;
      }
      try {
        const st = await navigator.permissions.query({ name } as unknown as PermissionDescriptor);
        states[name] = st.state;
        st.onchange = () => {
          states[name] = st.state;
          report();
        };
      } catch {
        states[name] = 'unsupported';
      }
    }
    report();
  }
  function report(): void {
    send({ t: 'cs:perm', states, available, policy: policyState, secureContext: typeof isSecureContext === 'boolean' ? isSecureContext : null });
  }
  if (typeof navigator.permissions?.query === 'function') void query();
  else {
    for (const n of NAMES) states[n] = 'unknown';
    report();
  }
})();
