# QuietWeb Score — methodology v1.0

The score estimates **how much of you a page exposes to third parties in this browser**. 100 means nothing concerning was observed. It is deterministic and explainable: the UI and reports list every deduction with its reasons. It is **not** a verdict on a site's privacy policy or server-side behaviour.

## Algorithm

```mermaid
flowchart LR
  A[Session] --> G{status = monitoring<br/>≥ 3 requests<br/>≥ 1.5 s observed?}
  G -- no --> I[Insufficient data<br/>score = null + reason]
  G -- yes --> D[Compute 7 capped factors]
  D --> S["score = clamp(100 − Σ deductions, 0, 100)"]
  S --> E[Exposure band]
  D --> C[Coverage %]
```

| Factor | Cap | Rule |
|---|---|---|
| Known trackers | 40 | Per tracking **organisation** with ≥ 1 *unblocked* request: advertising −6, social −4, analytics −3, cryptomining −10 |
| Fingerprinting | 25 | Pattern weights (4–10 by confidence and third-party attribution) + −6 per dataset-listed fingerprinting organisation |
| Third-party exposure | 10 | Unclassified/API third-party sites beyond the first 5: −1 each |
| Tracking cookies | 10 | −2 per cookie matching a documented tracking identifier or set on a tracker domain |
| Cookie security | 5 | HTTPS pages only: −1 per 3 cookies without `Secure`, −1 per 3 cookies living > 13 months |
| Sensitive API access | 9 | −3 per capability requested: camera/mic, screen capture, location, clipboard read, notifications |
| Insecure connections | 15 | Page over HTTP −10; −1 per unencrypted sub-request host (max 5); localhost exempt |

**Exposure bands:** ≥ 85 low · ≥ 65 moderate · ≥ 40 elevated · < 40 high.

## Anti-double-counting rules

- Each third-party domain counts **either** as a known tracker (by organisation) **or** as unclassified exposure, never both.
- Dataset *fingerprinting* organisations count under Fingerprinting, not Known trackers.
- Same-organisation domains are first-party. CDN, payment and authentication services are never penalised.
- Requests **confirmed blocked** do not count: they never reached the tracker.

## Fingerprinting evidence levels

| Level | Meaning | Score effect |
|---|---|---|
| Potential | The browser exposes this surface; nothing observed | none |
| Observed | An API was used, but in a way ordinary pages also use it (e.g. canvas read-back without text) | none |
| Pattern | A combination rarely needed except for identification: canvas text rendered and read back (7–10), unmasked GPU renderer query (5, or 8 with ≥ 20 WebGL parameter reads / extension listing), OfflineAudio → oscillator → compressor (10), font enumeration (≥ 20 distinct fonts with ≥ 30 measurements, or ≥ 20 `document.fonts.check` calls) (8), WebRTC probing without media (5), broad attribute sweep (≥ 12 entropy attributes: 4, ≥ 18: 8) | weighted (value in brackets) |
| Confirmed | Patterns from a script belonging to a dataset-listed fingerprinting organisation | via the −6 per fingerprinting organisation, not counted twice |

High-entropy client-hint requests are reported for transparency but carry no weight on their own.

A single API call is **never** reported as fingerprinting.

## Coverage

Coverage starts at 40 % and rises with instrumentation reporting (+25), cookie analysis (+15), more than 10 s of observation (+10) and more than 20 requests (+10). It is shown next to the score together with notes on what could not be seen.
