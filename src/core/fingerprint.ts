import type { Classifier } from './classifier';
import { registrableDomain } from './domain';
import type { FingerprintExtras, FingerprintState, TabSession } from './types';

/**
 * Fingerprinting surfaces. Keys are shared verbatim with the main-world instrumentation
 * (src/content/instrument.ts) — they are the only keys the bridge accepts.
 */
export type SurfaceGroup =
  | 'navigator'
  | 'screen'
  | 'canvas'
  | 'webgl'
  | 'audio'
  | 'fonts'
  | 'timezone'
  | 'webrtc'
  | 'media'
  | 'hints'
  | 'hardware'
  | 'sensitive';

export interface ApiInfo {
  label: string;
  group: SurfaceGroup;
  /** Contributes to "broad attribute collection" breadth counting. */
  entropy: boolean;
  /** Sensitive capability (camera/mic/location/clipboard/notifications). */
  sensitive?: boolean;
}

export const API_CATALOG: Record<string, ApiInfo> = {
  'navigator.userAgent': { label: 'navigator.userAgent', group: 'navigator', entropy: true },
  'navigator.platform': { label: 'navigator.platform', group: 'navigator', entropy: true },
  'navigator.language': { label: 'navigator.language', group: 'navigator', entropy: true },
  'navigator.languages': { label: 'navigator.languages', group: 'navigator', entropy: true },
  'navigator.hardwareConcurrency': { label: 'CPU core count', group: 'hardware', entropy: true },
  'navigator.deviceMemory': { label: 'Device memory', group: 'hardware', entropy: true },
  'navigator.plugins': { label: 'navigator.plugins', group: 'navigator', entropy: true },
  'navigator.mimeTypes': { label: 'navigator.mimeTypes', group: 'navigator', entropy: true },
  'navigator.maxTouchPoints': { label: 'Touch points', group: 'hardware', entropy: true },
  'navigator.vendor': { label: 'navigator.vendor', group: 'navigator', entropy: true },
  'navigator.doNotTrack': { label: 'Do Not Track flag', group: 'navigator', entropy: true },
  'navigator.webdriver': { label: 'Automation flag', group: 'navigator', entropy: false },
  'navigator.connection': { label: 'Network information', group: 'navigator', entropy: true },
  'navigator.pdfViewerEnabled': { label: 'PDF viewer flag', group: 'navigator', entropy: true },
  'navigator.userAgentData': { label: 'User-Agent Client Hints', group: 'hints', entropy: true },
  'uaData.getHighEntropyValues': { label: 'High-entropy client hints', group: 'hints', entropy: true },
  'navigator.getBattery': { label: 'Battery status', group: 'hardware', entropy: true },
  'navigator.storage.estimate': { label: 'Storage quota estimate', group: 'hardware', entropy: true },
  'permissions.query': { label: 'Permission state queries', group: 'navigator', entropy: true },
  'screen.width': { label: 'screen.width', group: 'screen', entropy: true },
  'screen.height': { label: 'screen.height', group: 'screen', entropy: true },
  'screen.availWidth': { label: 'screen.availWidth', group: 'screen', entropy: true },
  'screen.availHeight': { label: 'screen.availHeight', group: 'screen', entropy: true },
  'screen.colorDepth': { label: 'screen.colorDepth', group: 'screen', entropy: true },
  'screen.pixelDepth': { label: 'screen.pixelDepth', group: 'screen', entropy: true },
  'window.devicePixelRatio': { label: 'devicePixelRatio', group: 'screen', entropy: true },
  'canvas.toDataURL': { label: 'Canvas toDataURL()', group: 'canvas', entropy: true },
  'canvas.toBlob': { label: 'Canvas toBlob()', group: 'canvas', entropy: true },
  'canvas2d.getImageData': { label: 'Canvas getImageData()', group: 'canvas', entropy: true },
  'canvas2d.fillText': { label: 'Canvas fillText()', group: 'canvas', entropy: false },
  'canvas2d.measureText': { label: 'Canvas measureText()', group: 'fonts', entropy: false },
  'canvas2d.isPointInPath': { label: 'Canvas isPointInPath()', group: 'canvas', entropy: false },
  'webgl.getParameter': { label: 'WebGL getParameter()', group: 'webgl', entropy: true },
  'webgl.getExtension': { label: 'WebGL getExtension()', group: 'webgl', entropy: false },
  'webgl.getSupportedExtensions': { label: 'WebGL extension list', group: 'webgl', entropy: true },
  'webgl.readPixels': { label: 'WebGL readPixels()', group: 'webgl', entropy: true },
  'audio.OfflineAudioContext': { label: 'OfflineAudioContext', group: 'audio', entropy: true },
  'audio.AudioContext': { label: 'AudioContext', group: 'audio', entropy: false },
  'audio.createOscillator': { label: 'Audio oscillator', group: 'audio', entropy: false },
  'audio.createDynamicsCompressor': { label: 'Audio compressor', group: 'audio', entropy: false },
  'fonts.check': { label: 'document.fonts.check()', group: 'fonts', entropy: true },
  'intl.resolvedOptions': { label: 'Intl time zone / locale', group: 'timezone', entropy: true },
  'date.getTimezoneOffset': { label: 'Time-zone offset', group: 'timezone', entropy: true },
  'speech.getVoices': { label: 'Speech synthesis voices', group: 'hardware', entropy: true },
  'webrtc.RTCPeerConnection': { label: 'RTCPeerConnection', group: 'webrtc', entropy: false },
  'webrtc.createDataChannel': { label: 'RTC data channel', group: 'webrtc', entropy: false },
  'webrtc.createOffer': { label: 'RTC createOffer()', group: 'webrtc', entropy: false },
  'media.enumerateDevices': { label: 'Media device enumeration', group: 'media', entropy: true },
  'media.getUserMedia': { label: 'Camera/microphone request', group: 'sensitive', entropy: false, sensitive: true },
  'media.getDisplayMedia': { label: 'Screen capture request', group: 'sensitive', entropy: false, sensitive: true },
  'geo.getCurrentPosition': { label: 'Location request', group: 'sensitive', entropy: false, sensitive: true },
  'geo.watchPosition': { label: 'Continuous location watch', group: 'sensitive', entropy: false, sensitive: true },
  'notifications.requestPermission': { label: 'Notification permission request', group: 'sensitive', entropy: false, sensitive: true },
  'clipboard.readText': { label: 'Clipboard read', group: 'sensitive', entropy: false, sensitive: true },
  'clipboard.read': { label: 'Clipboard read (rich)', group: 'sensitive', entropy: false, sensitive: true },
  'clipboard.writeText': { label: 'Clipboard write', group: 'sensitive', entropy: false },
};

export const API_KEYS: ReadonlySet<string> = new Set(Object.keys(API_CATALOG));

export const EXTRA_KEYS: readonly (keyof FingerprintExtras)[] = [
  'canvasTextDraws',
  'canvasReadbacks',
  'canvasTextReadbacks',
  'fontsDistinct',
  'measureText',
  'fontChecks',
  'webglDebugInfo',
  'webglParams',
  'offlineAudio',
  'oscillators',
  'compressors',
  'rtcPeers',
  'rtcDataChannels',
  'rtcOffers',
  'mediaStreams',
  'geoDelivered',
] as const;

export function emptyExtras(): FingerprintExtras {
  return {
    canvasTextDraws: 0,
    canvasReadbacks: 0,
    canvasTextReadbacks: 0,
    fontsDistinct: 0,
    measureText: 0,
    fontChecks: 0,
    webglDebugInfo: 0,
    webglParams: 0,
    offlineAudio: 0,
    oscillators: 0,
    compressors: 0,
    rtcPeers: 0,
    rtcDataChannels: 0,
    rtcOffers: 0,
    mediaStreams: 0,
    mediaStreamKinds: [],
    geoDelivered: 0,
  };
}

export function emptyFingerprint(): FingerprintState {
  return { apis: {}, extras: emptyExtras() };
}

/** Evidence levels kept deliberately distinct in UI and reports. */
export type EvidenceLevel = 'potential' | 'observed' | 'pattern' | 'confirmed';

export interface FingerprintSignal {
  id: string;
  title: string;
  level: Exclude<EvidenceLevel, 'potential'>;
  confidence: 'low' | 'medium' | 'high';
  group: SurfaceGroup;
  reasoning: string[];
  scripts: string[];
  /** Score weight; 0 for observed-only signals. */
  weight: number;
}

export interface FingerprintAnalysis {
  signals: FingerprintSignal[];
  observedApis: { key: string; info: ApiInfo; count: number; scripts: string[]; inSubframe: boolean }[];
  breadth: number;
  patternsCount: number;
  confirmedCount: number;
  instrumentationActive: boolean;
}

function scriptsFor(state: FingerprintState, keys: string[]): string[] {
  const s = new Set<string>();
  for (const k of keys) for (const h of state.apis[k]?.scripts ?? []) s.add(h);
  return [...s].slice(0, 8);
}

function count(state: FingerprintState, key: string): number {
  return state.apis[key]?.count ?? 0;
}

/**
 * Turn raw API observations into explained signals. A single API call is never
 * treated as fingerprinting: patterns require combinations that ordinary page code
 * rarely needs (e.g. reading back rendered text pixels, enumerating many fonts,
 * running an audio graph offline).
 */
export function analyzeFingerprinting(session: Pick<TabSession, 'fingerprint' | 'site' | 'domains' | 'instrumentation'>, classifier: Classifier): FingerprintAnalysis {
  const fp = session.fingerprint;
  const x = fp.extras;
  const signals: FingerprintSignal[] = [];
  const thirdPartyScripts = (hosts: string[]) => hosts.filter((h) => registrableDomain(h) !== session.site);

  // Canvas
  const canvasKeys = ['canvas.toDataURL', 'canvas.toBlob', 'canvas2d.getImageData'];
  if (x.canvasTextReadbacks > 0) {
    const scripts = scriptsFor(fp, canvasKeys);
    const tp = thirdPartyScripts(scripts);
    signals.push({
      id: 'canvas-text-readback',
      title: 'Canvas text rendered and read back',
      level: 'pattern',
      confidence: tp.length || x.canvasTextReadbacks > 1 ? 'high' : 'medium',
      group: 'canvas',
      reasoning: [
        `Text was drawn onto a canvas and its pixels were read back ${x.canvasTextReadbacks}×.`,
        'Rendered text differs subtly between GPUs, drivers and font stacks, which makes the pixel output a stable device identifier.',
        tp.length ? `Read by third-party script(s): ${tp.join(', ')}.` : 'The reading script could not be attributed to a third party.',
      ],
      scripts,
      weight: tp.length ? 10 : 7,
    });
  } else if (x.canvasReadbacks > 0) {
    signals.push({
      id: 'canvas-readback',
      title: 'Canvas pixel read-back',
      level: 'observed',
      confidence: 'low',
      group: 'canvas',
      reasoning: [
        `Canvas pixels were read ${x.canvasReadbacks}× without prior text rendering.`,
        'Common for image editing, thumbnails and charts; on its own this is not a fingerprinting pattern.',
      ],
      scripts: scriptsFor(fp, canvasKeys),
      weight: 0,
    });
  }

  // WebGL
  if (x.webglDebugInfo > 0) {
    const scripts = scriptsFor(fp, ['webgl.getParameter', 'webgl.getExtension']);
    const strong = x.webglParams >= 20 || count(fp, 'webgl.getSupportedExtensions') > 0;
    signals.push({
      id: 'webgl-gpu-id',
      title: 'Graphics card identification via WebGL',
      level: 'pattern',
      confidence: strong ? 'high' : 'medium',
      group: 'webgl',
      reasoning: [
        'The unmasked GPU vendor/renderer (WEBGL_debug_renderer_info) was queried.',
        strong
          ? `Combined with ${x.webglParams} other WebGL parameter reads / extension listing — a typical capability-profiling sequence.`
          : 'Games and 3D apps sometimes use this to pick quality settings, so confidence is moderate.',
      ],
      scripts,
      weight: strong ? 8 : 5,
    });
  }

  // Audio
  if (x.offlineAudio > 0 && x.oscillators > 0 && x.compressors > 0) {
    signals.push({
      id: 'audio-stack',
      title: 'Audio-stack fingerprinting pattern',
      level: 'pattern',
      confidence: 'high',
      group: 'audio',
      reasoning: [
        'An OfflineAudioContext rendered an oscillator through a dynamics compressor without playing sound.',
        'This exact graph is the well-known technique for deriving a device signature from floating-point audio processing differences.',
      ],
      scripts: scriptsFor(fp, ['audio.OfflineAudioContext', 'audio.createOscillator', 'audio.createDynamicsCompressor']),
      weight: 10,
    });
  } else if (x.offlineAudio > 0) {
    signals.push({
      id: 'offline-audio',
      title: 'Offline audio processing',
      level: 'observed',
      confidence: 'low',
      group: 'audio',
      reasoning: ['An OfflineAudioContext was created. Used by audio tools legitimately; not enough on its own to indicate fingerprinting.'],
      scripts: scriptsFor(fp, ['audio.OfflineAudioContext']),
      weight: 0,
    });
  }

  // Fonts
  if ((x.fontsDistinct >= 20 && x.measureText >= 30) || x.fontChecks >= 20) {
    signals.push({
      id: 'font-enumeration',
      title: 'Installed-font enumeration',
      level: 'pattern',
      confidence: x.fontsDistinct >= 40 || x.fontChecks >= 50 ? 'high' : 'medium',
      group: 'fonts',
      reasoning: [
        x.fontChecks >= 20
          ? `document.fonts.check() was called ${x.fontChecks}× — probing for locally installed fonts.`
          : `Text was measured ${x.measureText}× across ${x.fontsDistinct} distinct font settings.`,
        'The set of installed fonts varies by OS, language and software, so probing many fonts narrows down the device.',
      ],
      scripts: scriptsFor(fp, ['canvas2d.measureText', 'fonts.check']),
      weight: 8,
    });
  }

  // WebRTC
  if (x.rtcPeers > 0 && (x.rtcDataChannels > 0 || x.rtcOffers > 0) && x.mediaStreams === 0 && count(fp, 'media.getUserMedia') === 0) {
    signals.push({
      id: 'webrtc-probe',
      title: 'WebRTC connection set-up without media',
      level: 'pattern',
      confidence: 'medium',
      group: 'webrtc',
      reasoning: [
        'A peer connection created a data channel/offer while no camera or microphone was used.',
        'This can expose network candidates (e.g. local or public IP addresses) — but real-time apps and games also do this.',
      ],
      scripts: scriptsFor(fp, ['webrtc.RTCPeerConnection', 'webrtc.createDataChannel', 'webrtc.createOffer']),
      weight: 5,
    });
  }

  // Client hints
  if (count(fp, 'uaData.getHighEntropyValues') > 0) {
    signals.push({
      id: 'client-hints',
      title: 'High-entropy client hints requested',
      level: 'observed',
      confidence: 'low',
      group: 'hints',
      reasoning: [
        'getHighEntropyValues() returns precise platform, model and full browser version.',
        'Sites use this for compatibility; it adds identifying detail when combined with other attributes.',
      ],
      scripts: scriptsFor(fp, ['uaData.getHighEntropyValues']),
      weight: 0,
    });
  }

  // Breadth of attribute collection
  const entropyKeys = Object.keys(fp.apis).filter((k) => API_CATALOG[k]?.entropy && fp.apis[k]!.count > 0);
  const breadth = entropyKeys.length;
  if (breadth >= 12) {
    const high = breadth >= 18;
    signals.push({
      id: 'attribute-breadth',
      title: 'Broad collection of device attributes',
      level: 'pattern',
      confidence: high ? 'high' : 'medium',
      group: 'navigator',
      reasoning: [
        `${breadth} distinct identifying attributes were read (screen, hardware, locale, browser properties…).`,
        'Each value is common on its own; collected together they form a combination that can be close to unique.',
        'Threshold: 12 distinct attributes for medium confidence, 18 for high.',
      ],
      scripts: scriptsFor(fp, entropyKeys),
      weight: high ? 8 : 4,
    });
  }

  // Confirmed: scripts or requests from domains classified as fingerprinting by the dataset.
  const confirmed = new Map<string, string>();
  for (const k of Object.keys(fp.apis)) {
    for (const h of fp.apis[k]!.scripts) {
      const c = classifier.classify(h);
      if (c.category === 'fingerprinting' || c.tags.includes('fingerprinting')) confirmed.set(h, c.entity ?? h);
    }
  }
  for (const d of Object.values(session.domains)) {
    if (d.thirdParty && !d.sameEntity && d.category === 'fingerprinting') confirmed.set(d.host, d.entity ?? d.host);
  }
  if (confirmed.size) {
    signals.push({
      id: 'known-fingerprinter',
      title: 'Known fingerprinting provider present',
      level: 'confirmed',
      confidence: 'high',
      group: 'navigator',
      reasoning: [
        `The tracker dataset lists ${[...new Set(confirmed.values())].join(', ')} as using fingerprinting techniques.`,
        'Requests to or API calls from these domains were observed on this page.',
      ],
      scripts: [...confirmed.keys()].slice(0, 8),
      weight: 0, // scored under the fingerprinting factor via patterns + known-tracker factor; avoid double counting
    });
  }

  const observedApis = Object.entries(fp.apis)
    .filter(([k]) => API_CATALOG[k])
    .map(([key, o]) => ({ key, info: API_CATALOG[key]!, count: o.count, scripts: o.scripts, inSubframe: o.inSubframe }))
    .sort((a, b) => b.count - a.count);

  return {
    signals,
    observedApis,
    breadth,
    patternsCount: signals.filter((s) => s.level === 'pattern').length,
    confirmedCount: signals.filter((s) => s.level === 'confirmed').length,
    instrumentationActive: session.instrumentation.active,
  };
}

/** What any website can potentially read without a permission prompt (shown as level 1 "potential"). */
export const POTENTIAL_SURFACES: { group: SurfaceGroup; label: string; detail: string }[] = [
  { group: 'navigator', label: 'Browser & OS identity', detail: 'User agent, platform, vendor, client hints.' },
  { group: 'screen', label: 'Display', detail: 'Screen size, available area, colour depth, pixel ratio.' },
  { group: 'hardware', label: 'Hardware', detail: 'CPU cores, approximate memory, touch support, battery (some browsers).' },
  { group: 'timezone', label: 'Locale & time zone', detail: 'Languages, time zone and formatting preferences.' },
  { group: 'canvas', label: 'Rendering', detail: 'Canvas and text rendering output, which varies by GPU and fonts.' },
  { group: 'webgl', label: 'Graphics card', detail: 'WebGL capabilities and (often) the GPU model.' },
  { group: 'audio', label: 'Audio processing', detail: 'Tiny floating-point differences in audio rendering.' },
  { group: 'fonts', label: 'Installed fonts', detail: 'Detectable by measuring text or probing font availability.' },
  { group: 'webrtc', label: 'Network', detail: 'WebRTC can reveal network candidates; IP address is always visible to servers.' },
  { group: 'media', label: 'Media devices', detail: 'Number and kinds of cameras/microphones (labels need permission).' },
];
