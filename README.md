# QuietWeb — Browser Privacy Intelligence

> **See what the web sees.**

QuietWeb is a local-first Chrome extension (Manifest V3) that shows, in plain language, who a web page talks to and what it learns about you: trackers, fingerprinting, cookies, permissions and the network of third parties behind every page. It can also block trackers using Chrome's Declarative Net Request engine.

All analysis happens on your device, and your browsing never leaves it. The one thing QuietWeb sends is an anonymous **weekly count** (trackers blocked, number of websites, the five most common tracking companies and a random install ID; never website names). It is on by default and can be switched off in **Settings → Weekly counts**. See [docs/threat-model.md](docs/threat-model.md).

| | |
|---|---|
| **Network monitor** | Every request, classified as first-party, tracker, essential service (CDN/payment/sign-in) or unknown. No bodies, headers or query strings are read. |
| **Tracker intelligence** | Disconnect's open tracker list (4,034 domains, 1,798 organisations), versioned and bundled for offline use. Same-company domains count as first-party. |
| **Fingerprinting detection** | Main-world instrumentation of canvas, WebGL, audio, fonts, navigator/screen, WebRTC, client hints and more. Evidence is graded **potential → observed → pattern → confirmed**. |
| **Cookie intelligence** | Lifetime, Secure, HttpOnly, SameSite, partitioning (CHIPS) and tracking purpose. Cookie **values are never stored**. Removal asks for confirmation and warns about sign-in cookies. |
| **Permissions** | Camera, microphone, location, notifications, clipboard and more. Shows the permission state, any Permissions-Policy restriction and observed use. Says *Unknown* where the browser does not tell. |
| **Tracking graph** | Interactive force-directed graph (canvas, zoom, filter, search, expand, fullscreen). |
| **Privacy score** | An explainable 0–100 score in which every deduction is itemised and capped. It reports *insufficient data* rather than inventing a number. |
| **Blocking** | Category rulesets, per-site protection, per-domain block/allow, custom rules, allowlist, temporary pause and recovery. Shows **confirmed blocked** separately from **rule matched but loaded** and from **blocked by something else**. |
| **Compare** | Snapshots side by side, plus an automated before/after protection run. |
| **Reports** | JSON, standalone HTML and print-to-PDF. All values are escaped and the report carries its own CSP. |

## Quick start

**Without building:** download [quietweb.zip](https://quietweb.vercel.app/quietweb.zip), unzip it, open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and choose the `quietweb` folder. `npm run site:build` produces this zip (`scripts/zip-extension.mjs`).

**From source:**

```bash
npm install
npm run build          # -> dist/  (unpacked extension)
```

1. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select `dist/` (Chrome 121+).
2. The welcome page opens. Click **Allow QuietWeb to observe websites**. This lets QuietWeb see the traffic, fingerprinting and cookies of the sites you visit. Without it, tracker blocking still works, but QuietWeb cannot see any traffic, so there is no live list, graph or score. Until you allow it, Chrome may show a harmless "You need to request host permissions" note on `chrome://extensions`; clear it and it will not return once access is allowed.
3. Start the offline test lab and browse its scenarios:

```bash
npm run lab            # http://news.localhost:7300
```

Other commands:

| Command | What it does |
|---|---|
| `npm run dev` | Rebuild the extension on change |
| `npm run typecheck` / `npm run lint` | TypeScript strict check / ESLint |
| `npm test` | Vitest unit tests |
| `npm run test:e2e` | Build `dist-e2e/` and run Playwright against the lab (needs `npx playwright install chromium`) |
| `npm run check` | typecheck + lint + unit tests + build |
| `npm run dataset` | Recompile the tracker dataset from the vendored list (`-- --fetch` refreshes it from GitHub) |
| `npm run site:dev` / `site:build` | Landing website (three.js / GSAP), served at http://localhost:5180 |

## Demo workflow (5 minutes)

1. `npm run lab`, then open **http://news.localhost:7300/tracked**. The toolbar badge counts trackers. Open the popup: score, top trackers, protection toggle.
2. Open the **side panel** (popup → *Live side panel*) and reload the page. Requests stream into the live feed. Switch to *Graph*.
3. Open **/fingerprint** and click *Run everything*. The dashboard's **Fingerprinting** view shows each technique graded with its reasoning and the script that ran it.
4. Open **/cookies**, then **Dashboard → Cookies**. Filter the tracking cookies (`_ga`, `lab_ad_id`, `_quietweb_lab_uid`), then remove one. A confirmation appears, with a warning if it looks like a sign-in cookie.
5. Open **/blocking**. The page itself reports that the ad, analytics and fingerprinting scripts were blocked, while the CDN and payment scripts loaded. Pause protection for the site in the popup and reload: they load.
6. **Dashboard → Compare → Before / after protection → Run comparison**. QuietWeb pauses protection, reloads and snapshots the page, then re-enables protection and repeats. The score difference is shown side by side.
7. **Dashboard → Reports**: export JSON or HTML, or print to PDF.
8. No lab? Pick **Demonstration (synthetic)** in the dashboard's source picker (top right). It shows a clearly labelled synthetic session.

## Architecture

```mermaid
flowchart LR
  subgraph Page["Web page (tab)"]
    I["instrument.js<br/>MAIN world<br/>API proxies, counts only"] -- "window.postMessage" --> B["bridge.js<br/>ISOLATED world<br/>validate · rate-limit"]
  end
  subgraph SW["Service worker (background)"]
    N["network.ts<br/>webRequest / webNavigation"] --> S[("Store<br/>in-memory sessions")]
    C["commands.ts<br/>zod-validated"] --> S
    S --> E["Engines (src/core)<br/>classifier · session · fingerprint<br/>cookies · score · rules · report"]
    BL["blocking.ts<br/>DNR rulesets + dynamic/session rules"]
    S -- "debounced flush" --> DB[("IndexedDB<br/>sessions · snapshots · stats")]
  end
  B -- "runtime.sendMessage (untrusted)" --> C
  UI["Popup · Side panel · Dashboard<br/>React + Tailwind"] -- "commands (extension origin only)" --> C
  S -- "port 'quietweb-ui' (throttled)" --> UI
  BL -- "chrome.declarativeNetRequest" --> Chrome[(Chrome network stack)]
  N -. "ERR_BLOCKED_BY_CLIENT + local rule match = confirmed block" .-> S
```

More detail: [docs/architecture.md](docs/architecture.md) · [scoring](docs/scoring.md) · [permissions](docs/permissions.md) · [threat model & privacy](docs/threat-model.md) · [limitations](docs/limitations.md) · [testing](docs/testing.md) · [troubleshooting](docs/troubleshooting.md) · [dataset & licensing](docs/dataset.md)

## Project layout

```
src/core/        pure, tested engines (no chrome.* calls)
src/background/  MV3 service worker: listeners, store, blocking, commands
src/content/     bridge (isolated world) + instrument (main world)
src/storage/     IndexedDB + settings
src/ui/          popup, side panel, dashboard (React)
data/            vendored Disconnect list, curated services, synthetic lab entities
public/rules/    generated static DNR rulesets
test-site/       offline lab server (*.localhost)
website/         landing site
tests/unit|e2e/  Vitest and Playwright
```

## Licensing

QuietWeb's source code is MIT. The tracker classifications derive from the [Disconnect tracking protection list](https://github.com/disconnectme/disconnect-tracking-protection) (© Disconnect, Inc., **CC BY-NC-SA 4.0**). The derived data (`src/generated/`, `public/rules/`) carries the same licence, which **does not allow commercial use**. See [docs/dataset.md](docs/dataset.md).
