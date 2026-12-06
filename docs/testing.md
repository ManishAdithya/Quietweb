# Testing

## Automated

```bash
npm test             # Vitest unit tests (tests/unit)
npm run test:e2e     # builds dist-e2e/ and runs Playwright (tests/e2e)
npm run check        # typecheck + lint + unit + build
```

| Suite | Covers |
|---|---|
| `domain.test.ts` | Host normalisation, PSL incl. private suffixes, `*.localhost`, sanitisation (query, credentials, emails, IDs, tokens), restricted pages, user domain input |
| `classifier.test.ts` | Longest-suffix matching, specific service beats organisation, unknown stays unknown, bare TLD, synthetic lab data, cache, dataset validation |
| `session.test.ts` | Classification of requests, same-entity, blocked vs blocked-other vs matched-not-blocked, ring buffer with exact counters, malformed input, redirects, insecure, frames, initiators, SPA, fingerprint batch validation, recovery after suspension, multi-tab isolation |
| `score.test.ts` | Insufficient data, restricted, clean page = 100, caps and explainability, blocked trackers not penalised, fingerprinting deductions, bands, evidence levels |
| `rules.test.ts` | Default rulesets, global pause / disabled, priorities and conflicts, matcher semantics (allowlist, site pause expiry, unblock, scoped custom rules) |
| `cookies-report.test.ts` | Tracking cookie names, tracker-domain cookies, values never copied, partitioning, removal warnings, summary, HTML report escaping + CSP, no values/store ids, demo protected vs unprotected |
| `messages-storage.test.ts` | Content/command/port schema validation, settings recovery, IndexedDB sessions (corrupted record dropped), snapshots, tracker stats merge, retention |
| `dataset.test.ts` | Compiler output, invalid domains skipped, email lists excluded, DNR rule shape, same-org exclusions, minimum-size safeguard |
| `e2e/extension.spec.ts` | Real Chromium + extension + lab: synthetic trackers blocked while CDN/payment load, fingerprinting detected, site pause/resume, malformed command rejected, dashboard/popup render without errors, popup simple view explains the page in plain words |

**E2E browsers** (`tests/e2e/launch.ts`, always a throwaway profile):

- **Windows with Google Chrome installed (default there):** the tests drive your installed Chrome. Branded Chrome ignores `--load-extension`, so the extension is loaded through the DevTools protocol (`Extensions.loadUnpacked`, enabled by `--enable-unsafe-extension-debugging`). Some Windows builds refuse to start Playwright's unsigned Chromium at all ("side-by-side configuration is incorrect"), which is why Chrome is preferred.
- **Elsewhere:** Playwright's Chromium (`npx playwright install chromium`) with `--load-extension`.
- Override with `QW_E2E_BROWSER=chrome|chromium`, or point at a Chrome binary with `QW_CHROME_PATH`. Set `HEADED=1` to watch, and `SHOT=path.png` to save a screenshot of the popup test.

## Manual verification checklist

1. Load `dist/`; the welcome page opens; grant site access.
2. `npm run lab` → `/tracked`: badge shows 4–5 trackers; popup score is elevated; side panel streams requests.
3. `/clean.localhost`: score 100 / low exposure; no trackers.
4. `/fingerprint` → *Run everything*: Fingerprinting view shows canvas, WebGL, audio, fonts, WebRTC patterns.
5. `/cookies`: Cookies view lists `_ga`, `lab_ad_id` as tracking and `__Host-lab_csrf` as security. Removing `lab_session` warns about sign-out.
6. `/permissions`: request location and deny it. The Permissions view shows *denied* and the observed request.
7. `/blocking`: page reports ad/metrics/fp blocked; popup *Pause for this site* → reload → loaded; resume.
8. `/redirect`: redirect chain listed, with the third-party click tracker.
9. `/spa`: route changes appear as navigations without a reload; lazy analytics appears on `/settings`.
10. `/volume?n=1000`: UI stays responsive; request table scrolls smoothly; counters stay exact.
11. Close the browser and reopen it: saved snapshots persist; the paused site is unpaused (session rules).
12. Wait for the service worker to stop (`chrome://serviceworker-internals`), then reload a lab page: data continues.
13. Reports → export HTML/JSON; print to PDF.
