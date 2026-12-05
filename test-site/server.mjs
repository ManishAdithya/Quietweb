#!/usr/bin/env node
/**
 * QuietWeb Lab — a controlled, offline test environment.
 *
 * One HTTP server; virtual hosts are selected by the Host header. Chrome resolves every
 * *.localhost name to 127.0.0.1, so each host below is a distinct "site" with no DNS setup:
 *
 *   news.localhost        first-party lab website (scenarios)
 *   clean.localhost       a site with no third parties at all
 *   adnet-sim.localhost   SYNTHETIC advertising tracker
 *   metrics-sim.localhost SYNTHETIC analytics tracker
 *   social-sim.localhost  SYNTHETIC social widget
 *   fp-sim.localhost      SYNTHETIC fingerprinting provider
 *   cdn-sim.localhost     SYNTHETIC CDN (classified as essential)
 *   pay-sim.localhost     SYNTHETIC payment provider (classified as essential)
 *   widgets-sim.localhost UNCLASSIFIED third party (stays "unknown")
 *
 * Nothing here contacts the internet. Synthetic classifications live in data/lab-trackers.json.
 *
 *   node test-site/server.mjs [--port 7300]
 */
import { createServer } from 'node:http';

const portArg = process.argv.indexOf('--port');
const PORT = Number(portArg > 0 ? process.argv[portArg + 1] : process.env.PORT ?? 7300);
const O = (h) => `http://${h}.localhost:${PORT}`;
const NEWS = O('news');

const css = `
:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;font:15px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#060912;color:#e8edf7}
a{color:#67e8f9}main{max-width:980px;margin:0 auto;padding:32px 24px}h1{font-size:30px;margin:.2em 0}h2{font-size:18px;margin-top:28px}
.tag{display:inline-block;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#a78bfa;border:1px solid #a78bfa55;border-radius:99px;padding:2px 10px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:12px}
.card{display:block;text-decoration:none;color:inherit;background:#0d1424;border:1px solid #ffffff14;border-radius:14px;padding:16px;transition:.2s}.card:hover{border-color:#22d3ee66;transform:translateY(-2px)}
.card b{display:block;color:#fff;margin-bottom:4px}.card span{color:#8a9bbd;font-size:13px}
button{font:inherit;background:#18243c;color:#e8edf7;border:1px solid #ffffff22;border-radius:10px;padding:8px 14px;cursor:pointer;margin:4px 6px 4px 0}button:hover{border-color:#22d3ee}
.log{font:12px/1.6 ui-monospace,Menlo,monospace;background:#04060c;border:1px solid #ffffff14;border-radius:12px;padding:12px;min-height:60px;white-space:pre-wrap;color:#a9b6d1}
.ok{color:#34d399}.bad{color:#ff4d6d}nav a{margin-right:14px}iframe{border:1px solid #ffffff22;border-radius:12px;background:#0d1424}
.warn{background:#ffb02014;border:1px solid #ffb02044;border-radius:12px;padding:10px 14px;color:#ffd27a;font-size:13px}`;

const page = (title, body, extraHead = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · QuietWeb Lab</title><style>${css}</style>${extraHead}</head><body><main>
<nav><a href="${NEWS}/">◆ QuietWeb Lab</a><a href="${NEWS}/tracked">Tracked</a><a href="${O('clean')}/">Clean</a><a href="${NEWS}/fingerprint">Fingerprint</a><a href="${NEWS}/cookies">Cookies</a><a href="${NEWS}/permissions">Permissions</a><a href="${NEWS}/spa">SPA</a></nav>
${body}
<p style="margin-top:40px;color:#64748b;font-size:12px">Synthetic test environment. All third parties are simulated on *.localhost and classified with clearly-labelled synthetic test data.</p>
</main></body></html>`;

const scenarios = [
  ['/tracked', 'Typical tracked news page', 'Ads, analytics, social widget, fingerprinting script, CDN, payments and an unclassified API.'],
  [`${O('clean')}/`, 'Clean site (no trackers)', 'Only first-party requests — the score should stay high.'],
  ['/fingerprint', 'Fingerprinting techniques', 'Canvas, WebGL, AudioContext, navigator breadth, font enumeration, WebRTC — run on demand.'],
  ['/cookies', 'Cookie attributes', 'Session/persistent, Secure, HttpOnly, SameSite variants, long-lived and third-party cookies.'],
  ['/permissions', 'Permission requests', 'Geolocation, notifications, camera/microphone and clipboard prompts.'],
  ['/redirect', 'Redirect chains', 'First-party redirect chain, then a third-party click-tracking redirect.'],
  ['/iframes', 'Cross-origin iframes', 'Third-party frames, one of which fingerprints from inside the frame.'],
  ['/spa', 'Single-page app navigation', 'pushState route changes with per-route API calls.'],
  ['/volume?n=300', 'High-volume activity', 'Hundreds of requests to many synthetic subdomains — performance & virtualisation.'],
  ['/blocking', 'Tracker blocking check', 'Shows on the page which synthetic trackers actually loaded vs were blocked.'],
  ['/normal', 'Normal behaviour without tracking', 'Uses a CDN and a payment script — third-party, but essential and not penalised.'],
];

function home() {
  return page(
    'Home',
    `<span class="tag">Synthetic · offline</span><h1>QuietWeb Lab</h1>
<p style="color:#a9b6d1;max-width:680px">Reproducible scenarios for demonstrating and testing QuietWeb. Open a scenario, then open the QuietWeb popup, side panel or dashboard. Reload a scenario to start a fresh analysis.</p>
<div class="grid">${scenarios.map(([href, t, d]) => `<a class="card" href="${href.startsWith('http') ? href : NEWS + href}"><b>${t}</b><span>${d}</span></a>`).join('')}</div>`,
  );
}

const trackersHtml = `
<script src="${O('cdn-sim')}/lib.js"></script>
<link rel="stylesheet" href="${O('cdn-sim')}/font.css">
<script src="${O('adnet-sim')}/ad.js" async></script>
<script src="${O('metrics-sim')}/m.js" async></script>
<script src="${O('fp-sim')}/fp.js" async></script>
<script src="${O('pay-sim')}/checkout.js" async></script>`;

function tracked() {
  return page(
    'Tracked news page',
    `<span class="tag">Scenario</span><h1>Breaking: Lab mice discover privacy</h1>
<p style="color:#a9b6d1">This article loads a typical mix of third parties. Watch the QuietWeb side panel as requests arrive.</p>
<img src="${O('cdn-sim')}/img/hero.svg" width="640" height="200" alt="hero" style="max-width:100%;border-radius:14px">
<div id="ad-slot" class="card" style="margin:16px 0"><b>Advertisement slot</b><span id="ad-status">waiting for ad network…</span></div>
<h2>Comments (social widget)</h2>
<iframe src="${O('social-sim')}/widget" width="100%" height="110" title="social widget"></iframe>
<h2>Live data (unclassified third-party API)</h2><div id="api" class="log">loading…</div>
<script>
fetch('${O('widgets-sim')}/api/data').then(r=>r.json()).then(j=>{document.getElementById('api').textContent=JSON.stringify(j)}).catch(e=>{document.getElementById('api').textContent='request failed: '+e.message});
setTimeout(()=>{navigator.sendBeacon && navigator.sendBeacon('${O('metrics-sim')}/collect?e=scroll')},1500);
</script>${trackersHtml}`,
  );
}

function clean() {
  return page(
    'Clean site',
    `<span class="tag">Scenario</span><h1>A calm, first-party-only page</h1>
<p>No third parties. Assets come from this site only.</p><img src="/logo.svg" width="120" height="120" alt="logo">
<div id="out" class="log"></div><script src="/app.js"></script>`,
  );
}

function fingerprint() {
  return page(
    'Fingerprinting',
    `<span class="tag">Scenario</span><h1>Fingerprinting techniques</h1>
<p class="warn">Each button runs a technique in this page (first-party). Results are computed locally and never sent anywhere.</p>
<button onclick="canvasFp()">Canvas text read-back</button><button onclick="webglFp()">WebGL GPU identification</button><button onclick="audioFp()">Audio stack</button>
<button onclick="navFp()">Navigator / screen breadth</button><button onclick="fontFp()">Font enumeration</button><button onclick="rtcFp()">WebRTC probe</button><button onclick="all()">Run everything</button>
<h2>Output</h2><div id="log" class="log"></div>
<script>
const log=(m)=>{document.getElementById('log').textContent+=m+'\\n'};
function canvasFp(){const c=document.createElement('canvas');c.width=240;c.height=60;const x=c.getContext('2d');x.textBaseline='top';x.font='14px Arial';x.fillStyle='#f60';x.fillRect(125,1,62,20);x.fillStyle='#069';x.fillText('Cwm fjordbank glyphs vext quiz 😃',2,15);x.fillStyle='rgba(102,204,0,.7)';x.fillText('Cwm fjordbank glyphs',4,17);log('canvas: '+c.toDataURL().length+' bytes read back')}
function webglFp(){const gl=document.createElement('canvas').getContext('webgl');if(!gl)return log('webgl unavailable');const e=gl.getExtension('WEBGL_debug_renderer_info');const ps=[gl.VERSION,gl.SHADING_LANGUAGE_VERSION,gl.VENDOR,gl.RENDERER,gl.MAX_TEXTURE_SIZE,gl.MAX_VIEWPORT_DIMS,gl.MAX_RENDERBUFFER_SIZE,gl.ALIASED_LINE_WIDTH_RANGE,gl.ALIASED_POINT_SIZE_RANGE,gl.MAX_VERTEX_ATTRIBS,gl.MAX_VERTEX_UNIFORM_VECTORS,gl.MAX_FRAGMENT_UNIFORM_VECTORS,gl.MAX_VARYING_VECTORS,gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS,gl.MAX_TEXTURE_IMAGE_UNITS,gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS,gl.MAX_CUBE_MAP_TEXTURE_SIZE,gl.RED_BITS,gl.GREEN_BITS,gl.BLUE_BITS,gl.ALPHA_BITS,gl.DEPTH_BITS,gl.STENCIL_BITS];ps.forEach(p=>gl.getParameter(p));gl.getSupportedExtensions();if(e)log('gpu: '+gl.getParameter(e.UNMASKED_RENDERER_WEBGL));log('webgl: '+ps.length+' parameters read')}
async function audioFp(){const C=window.OfflineAudioContext;const ctx=new C(1,5000,44100);const o=ctx.createOscillator();o.type='triangle';o.frequency.value=1e4;const k=ctx.createDynamicsCompressor();o.connect(k);k.connect(ctx.destination);o.start(0);const b=await ctx.startRendering();let s=0;const d=b.getChannelData(0);for(let i=4500;i<5000;i++)s+=Math.abs(d[i]);log('audio: rendered, sum='+s.toFixed(6))}
function navFp(){const n=navigator,s=screen;const v=[n.userAgent,n.platform,n.language,n.languages,n.hardwareConcurrency,n.deviceMemory,n.plugins.length,n.mimeTypes.length,n.maxTouchPoints,n.vendor,n.doNotTrack,n.pdfViewerEnabled,s.width,s.height,s.availWidth,s.availHeight,s.colorDepth,s.pixelDepth,devicePixelRatio,Intl.DateTimeFormat().resolvedOptions().timeZone,new Date().getTimezoneOffset()];n.userAgentData&&n.userAgentData.getHighEntropyValues(['platformVersion','model','fullVersionList']);n.getBattery&&n.getBattery().catch(()=>{});log('navigator/screen: '+v.length+' attributes read')}
function fontFp(){const c=document.createElement('canvas').getContext('2d');const fonts=['Arial','Verdana','Times New Roman','Courier New','Georgia','Palatino','Garamond','Bookman','Comic Sans MS','Trebuchet MS','Arial Black','Impact','Tahoma','Segoe UI','Calibri','Cambria','Consolas','Candara','Constantia','Corbel','Franklin Gothic','Gill Sans','Helvetica','Lucida Console','Lucida Sans','Monaco','Optima','Futura','Didot','Rockwell','Baskerville','Menlo','Roboto','Ubuntu','Noto Sans','Fira Sans','Source Sans Pro','Open Sans','Lato','Montserrat'];let found=0;const base=(f)=>{c.font='72px '+f;return c.measureText('mmmmmmmmmmlli').width};const b=base('monospace');fonts.forEach(f=>{if(base("'"+f+"',monospace")!==b)found++});fonts.slice(0,25).forEach(f=>document.fonts.check('12px "'+f+'"'));log('fonts: probed '+fonts.length+', '+found+' differ from fallback')}
async function rtcFp(){try{const pc=new RTCPeerConnection({iceServers:[]});pc.createDataChannel('x');const o=await pc.createOffer();await pc.setLocalDescription(o);setTimeout(()=>pc.close(),500);log('webrtc: offer created ('+o.sdp.length+' bytes)')}catch(e){log('webrtc failed: '+e.message)}}
async function all(){canvasFp();webglFp();await audioFp();navFp();fontFp();await rtcFp()}
</script>`,
  );
}

function cookiesPage() {
  return page(
    'Cookies',
    `<span class="tag">Scenario</span><h1>Cookie attributes</h1>
<p>This response set a variety of first-party cookies via <code>Set-Cookie</code>. The frames below set third-party cookies (your browser’s third-party cookie settings decide whether they are accepted).</p>
<iframe src="${O('adnet-sim')}/frame" width="48%" height="80" title="ad frame"></iframe> <iframe src="${O('social-sim')}/widget" width="48%" height="80" title="social"></iframe>
<h2>document.cookie (non-HttpOnly only)</h2><div class="log" id="c"></div><script>document.getElementById('c').textContent=document.cookie.split('; ').map(s=>s.split('=')[0]).join('\\n')</script>`,
  );
}
const COOKIE_HEADERS = [
  'lab_session=1; Path=/; HttpOnly; SameSite=Lax',
  'lab_pref_theme=dark; Path=/; Max-Age=31536000; SameSite=Lax',
  'lab_consent=granted; Path=/; Max-Age=15552000; SameSite=Lax',
  '_ga=GA1.1.synthetic; Path=/; Max-Age=63072000; SameSite=Lax',
  'lab_strict=1; Path=/; SameSite=Strict; Secure',
  'lab_insecure_long=1; Path=/; Max-Age=94608000',
  '__Host-lab_csrf=1; Path=/; Secure; HttpOnly; SameSite=Strict',
];

function permissionsPage() {
  return page(
    'Permissions',
    `<span class="tag">Scenario</span><h1>Permission requests</h1><p>Each button triggers a real browser permission flow. Decline or allow — QuietWeb reports the state and what was observed.</p>
<button onclick="geo()">Request location</button><button onclick="notif()">Request notifications</button><button onclick="cam()">Request camera + mic</button><button onclick="clip()">Read clipboard</button><button onclick="navigator.clipboard.writeText('quietweb lab')">Write clipboard</button>
<div id="log" class="log"></div><script>
const log=(m)=>{document.getElementById('log').textContent+=m+'\\n'};
function geo(){navigator.geolocation.getCurrentPosition(p=>log('position delivered (accuracy '+Math.round(p.coords.accuracy)+'m)'),e=>log('location: '+e.message))}
function notif(){Notification.requestPermission().then(s=>log('notifications: '+s))}
function cam(){navigator.mediaDevices.getUserMedia({video:true,audio:true}).then(s=>{log('stream: '+s.getTracks().map(t=>t.kind).join('+'));setTimeout(()=>s.getTracks().forEach(t=>t.stop()),3000)}).catch(e=>log('camera/mic: '+e.name))}
function clip(){navigator.clipboard.readText().then(t=>log('clipboard read ('+t.length+' chars)')).catch(e=>log('clipboard: '+e.name))}
navigator.mediaDevices&&navigator.mediaDevices.enumerateDevices().then(d=>log(d.length+' media devices enumerated'));
</script>`,
  );
}

function iframes() {
  return page(
    'Iframes',
    `<span class="tag">Scenario</span><h1>Cross-origin iframes</h1>
<p>Three third-party frames. The fingerprinting frame runs canvas + navigator probing <i>inside</i> the iframe.</p>
<iframe src="${O('fp-sim')}/frame" width="32%" height="120" title="fp frame"></iframe>
<iframe src="${O('social-sim')}/widget" width="32%" height="120" title="social"></iframe>
<iframe src="${O('widgets-sim')}/embed" width="32%" height="120" title="unknown widget"></iframe>
<iframe srcdoc="<p style='color:#8a9bbd;font:13px system-ui'>srcdoc frame (same origin as parent)</p>" width="32%" height="60" title="srcdoc"></iframe>`,
  );
}

function spa() {
  return page(
    'SPA',
    `<span class="tag">Scenario</span><h1>Single-page app</h1><p>Route changes use history.pushState — no page reload. Each route fetches data; route 3 loads an analytics tracker lazily.</p>
<button onclick="go('/spa/inbox')">/inbox</button><button onclick="go('/spa/profile')">/profile</button><button onclick="go('/spa/settings')">/settings (lazy analytics)</button><button onclick="location.hash='tab-'+Date.now()%100">#hash change</button>
<div id="view" class="log">home</div><script>
async function go(p){history.pushState({},'',p);document.getElementById('view').textContent='route '+p;await fetch('/api/route?r='+encodeURIComponent(p)).catch(()=>{});if(p.endsWith('settings')){const s=document.createElement('script');s.src='${O('metrics-sim')}/m.js?spa=1';document.body.appendChild(s)}}
addEventListener('popstate',()=>document.getElementById('view').textContent='route '+location.pathname);
</script>`,
  );
}

function volume(n) {
  const k = Math.max(10, Math.min(1000, n || 300));
  return page(
    'High volume',
    `<span class="tag">Scenario</span><h1>High-volume activity (${k} requests)</h1><p>Requests to ${Math.ceil(k / 10)} synthetic subdomains across CDN, ad and unknown hosts.</p><div id="log" class="log"></div>
<script>
const N=${k};let done=0;const hosts=['cdn','adnet','widgets','metrics'];
for(let i=0;i<N;i++){const h=hosts[i%4];const sub='s'+(i%Math.ceil(N/10));const img=new Image();img.onload=img.onerror=()=>{done++;if(done%25===0||done===N)document.getElementById('log').textContent=done+' / '+N+' requests finished'};img.src='http://'+sub+'.'+h+'-sim.localhost:${PORT}/px.gif?i='+i}
</script>`,
  );
}

function blocking() {
  return page(
    'Blocking check',
    `<span class="tag">Scenario</span><h1>Tracker blocking check</h1><p>Each synthetic script sets a flag when it runs. With QuietWeb protection on (advertising, analytics and fingerprinting categories), those three should be <span class="bad">blocked</span>; social is not blocked by default; essential services always load.</p>
<div id="log" class="log">checking…</div>
<script src="${O('adnet-sim')}/ad.js"></script><script src="${O('metrics-sim')}/m.js"></script><script src="${O('fp-sim')}/fp.js?passive=1"></script><script src="${O('social-sim')}/sdk.js"></script><script src="${O('cdn-sim')}/lib.js"></script><script src="${O('pay-sim')}/checkout.js"></script>
<script>setTimeout(()=>{const f=window.__lab||{};document.getElementById('log').innerHTML=[['adnet-sim (advertising)','ad'],['metrics-sim (analytics)','metrics'],['fp-sim (fingerprinting)','fp'],['social-sim (social)','social'],['cdn-sim (CDN)','cdn'],['pay-sim (payment)','pay']].map(([l,k])=>l+': '+(f[k]?'<span class=ok>loaded</span>':'<span class=bad>blocked / not loaded</span>')).join('<br>')},800)</script>`,
  );
}

function normal() {
  return page(
    'Normal behaviour',
    `<span class="tag">Scenario</span><h1>Shop checkout (no tracking)</h1><p>Uses a CDN library and a payment provider script. They are third-party but essential: QuietWeb classifies them and does not penalise them.</p>
<script src="${O('cdn-sim')}/lib.js"></script><script src="${O('pay-sim')}/checkout.js"></script><img src="${O('cdn-sim')}/img/product.svg" width="200" height="120" alt="product"><div id="log" class="log"></div>
<script>setTimeout(()=>document.getElementById('log').textContent='cdn loaded: '+!!(window.__lab&&window.__lab.cdn)+'\\npayment loaded: '+!!(window.__lab&&window.__lab.pay),500)</script>`,
  );
}

const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
const svg = (label, c1 = '#22d3ee', c2 = '#a78bfa') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 200"><defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="640" height="200" rx="20" fill="#0d1424"/><rect x="20" y="20" width="600" height="160" rx="14" fill="url(#g)" opacity=".25"/><text x="320" y="110" fill="#e8edf7" font-family="system-ui" font-size="28" text-anchor="middle">${label}</text></svg>`;

const FP_JS = `(function(){window.__lab=window.__lab||{};window.__lab.fp=true;if(location.search.includes('passive'))return;
function run(){try{var c=document.createElement('canvas');c.width=200;c.height=40;var x=c.getContext('2d');x.font='15px Arial';x.fillText('fp-sim \\u{1F600}',2,20);c.toDataURL();
var gl=document.createElement('canvas').getContext('webgl');if(gl){var e=gl.getExtension('WEBGL_debug_renderer_info');e&&gl.getParameter(e.UNMASKED_RENDERER_WEBGL);for(var i=0;i<22;i++)gl.getParameter(gl.MAX_TEXTURE_SIZE);gl.getSupportedExtensions()}
var n=navigator;[n.userAgent,n.platform,n.languages,n.hardwareConcurrency,n.deviceMemory,n.plugins,n.maxTouchPoints,n.vendor,screen.width,screen.height,screen.colorDepth,screen.availWidth,devicePixelRatio,new Date().getTimezoneOffset(),Intl.DateTimeFormat().resolvedOptions().timeZone];
var A=window.OfflineAudioContext;if(A){var a=new A(1,4410,44100),o=a.createOscillator(),k=a.createDynamicsCompressor();o.connect(k);k.connect(a.destination);o.start(0);a.startRendering().catch(function(){})}
new Image().src='${O('fp-sim')}/collect.gif?h='+Math.random().toString(36).slice(2,8)}catch(err){}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);else run()})();`;

const routes = {
  news: (path, url, res) => {
    if (path === '/') return html(res, home());
    if (path === '/tracked') return html(res, tracked());
    if (path === '/fingerprint') return html(res, fingerprint());
    if (path === '/cookies') return html(res, cookiesPage(), { 'Set-Cookie': COOKIE_HEADERS });
    if (path === '/permissions') return html(res, permissionsPage());
    if (path === '/iframes') return html(res, iframes());
    if (path === '/spa' || path.startsWith('/spa/')) return html(res, spa());
    if (path === '/volume') return html(res, volume(Number(url.searchParams.get('n'))));
    if (path === '/blocking') return html(res, blocking());
    if (path === '/normal') return html(res, normal());
    if (path === '/redirect') return redirect(res, `${NEWS}/redirect/step2`);
    if (path === '/redirect/step2') return redirect(res, `${O('adnet-sim')}/click?to=${encodeURIComponent(NEWS + '/redirect/landed')}`);
    if (path === '/redirect/landed') return html(res, page('Redirect landed', `<span class="tag">Scenario</span><h1>Redirect chain complete</h1><p>news.localhost/redirect → /redirect/step2 → adnet-sim.localhost/click (third-party click tracker) → here.</p><img src="${O('adnet-sim')}/redir-px?step=1" width="1" height="1" alt="">`));
    if (path === '/api/route') return json(res, { route: url.searchParams.get('r') });
    return notFound(res);
  },
  clean: (path, _url, res) => {
    if (path === '/') return html(res, clean());
    if (path === '/app.js') return js(res, `document.getElementById('out').textContent='first-party script ran at '+new Date().toLocaleTimeString();fetch('/api/status').then(r=>r.json()).then(j=>document.getElementById('out').textContent+='\\nstatus: '+j.status)`);
    if (path === '/api/status') return json(res, { status: 'ok' });
    if (path === '/logo.svg') return svgRes(res, svg('clean'));
    return notFound(res);
  },
  'adnet-sim': (path, url, res) => {
    if (path === '/ad.js') return js(res, `(function(){window.__lab=window.__lab||{};window.__lab.ad=true;var s=document.getElementById('ad-status');if(s)s.textContent='ad served by adnet-sim (synthetic)';new Image().src='${O('adnet-sim')}/px.gif?imp=1';new Image().src='${O('metrics-sim')}/collect.gif?via=adnet'})();`);
    if (path === '/px.gif' || path === '/redir-px') return gif(res, { 'Set-Cookie': 'lab_ad_id=synthetic; Path=/; Max-Age=31536000; SameSite=None; Secure' });
    if (path === '/frame') return html(res, `<body style="background:#0d1424;color:#8a9bbd;font:12px system-ui">adnet-sim frame<img src="/px.gif"></body>`, { 'Set-Cookie': 'lab_ad_id=synthetic; Path=/; Max-Age=31536000; SameSite=None; Secure' });
    if (path === '/click') {
      const to = url.searchParams.get('to') ?? NEWS;
      return redirect(res, to.startsWith(NEWS) ? to : NEWS);
    }
    return gif(res);
  },
  'metrics-sim': (path, _url, res) => {
    if (path === '/m.js') return js(res, `(function(){window.__lab=window.__lab||{};window.__lab.metrics=true;new Image().src='${O('metrics-sim')}/collect.gif?pv=1&t='+Date.now()})();`);
    if (path === '/collect' && _url) return empty(res, 204);
    return gif(res, { 'Set-Cookie': '_quietweb_lab_uid=synthetic; Path=/; Max-Age=63072000; SameSite=None; Secure' });
  },
  'social-sim': (path, _url, res) => {
    if (path === '/widget') return html(res, `<body style="margin:0;background:#0d1424;color:#e8edf7;font:13px system-ui;padding:12px">👍 <b>Like</b> · 42 people like this <span style="color:#8a9bbd">(social-sim widget — synthetic)</span><img src="/px.gif" alt=""></body>`, { 'Set-Cookie': 'social_sim_session=synthetic; Path=/; Max-Age=31536000; SameSite=None; Secure' });
    if (path === '/sdk.js') return js(res, `window.__lab=window.__lab||{};window.__lab.social=true;`);
    return gif(res);
  },
  'fp-sim': (path, _url, res) => {
    if (path === '/fp.js') return js(res, FP_JS);
    if (path === '/frame') return html(res, `<body style="margin:0;background:#0d1424;color:#8a9bbd;font:12px system-ui;padding:10px">fp-sim frame (fingerprints inside this iframe)<script src="/fp.js"></script></body>`);
    return gif(res);
  },
  'cdn-sim': (path, _url, res) => {
    if (path === '/lib.js') return js(res, `window.__lab=window.__lab||{};window.__lab.cdn=true;`);
    if (path === '/font.css') return send(res, 200, 'text/css', `body{letter-spacing:.005em}`);
    if (path.startsWith('/img/')) return svgRes(res, svg(path.slice(5).replace('.svg', '')));
    return gif(res);
  },
  'pay-sim': (path, _url, res) => {
    if (path === '/checkout.js') return js(res, `window.__lab=window.__lab||{};window.__lab.pay=true;`);
    return gif(res);
  },
  'widgets-sim': (path, _url, res) => {
    if (path === '/api/data') return json(res, { temperature: 21, source: 'widgets-sim (unclassified third party)' });
    if (path === '/embed') return html(res, `<body style="margin:0;background:#0d1424;color:#8a9bbd;font:12px system-ui;padding:10px">widgets-sim embed (unknown classification)</body>`);
    return gif(res);
  },
};

function send(res, status, type, body, headers = {}) {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Timing-Allow-Origin': '*',
    ...headers,
  });
  res.end(body);
}
const html = (res, body, h) => send(res, 200, 'text/html; charset=utf-8', body, h);
const js = (res, body) => send(res, 200, 'application/javascript; charset=utf-8', body);
const json = (res, obj) => send(res, 200, 'application/json', JSON.stringify(obj));
const gif = (res, h) => send(res, 200, 'image/gif', GIF, h);
const svgRes = (res, body) => send(res, 200, 'image/svg+xml', body);
const empty = (res, status) => send(res, status, 'text/plain', '');
const redirect = (res, to) => send(res, 302, 'text/plain', '', { Location: to });
const notFound = (res) => send(res, 404, 'text/plain', 'not found');

const server = createServer((req, res) => {
  const host = (req.headers.host ?? '').split(':')[0].toLowerCase();
  let url;
  try {
    url = new URL(req.url ?? '/', `http://${host}`);
  } catch {
    return notFound(res);
  }
  const label = host === 'localhost' || host === '127.0.0.1' ? 'news' : host.replace(/\.localhost$/, '').split('.').pop();
  const handler = routes[label];
  if (!handler) return notFound(res);
  try {
    handler(url.pathname, url, res);
  } catch (e) {
    send(res, 500, 'text/plain', String(e));
  }
});

server.listen(PORT, () => {
  console.log(`QuietWeb Lab running → ${NEWS}/`);
  console.log(`Clean site            → ${O('clean')}/`);
});
