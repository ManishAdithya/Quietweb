# Architecture

QuietWeb is split into **pure engines** (`src/core`, no `chrome.*` calls, fully unit-tested) and **thin adapters** that connect them to Chrome APIs (`src/background`, `src/content`, `src/storage`, `src/ui`).

## Components

```mermaid
flowchart TB
  subgraph content["Content scripts (registered dynamically, all frames, document_start)"]
    INS["instrument.ts — MAIN world<br/>Proxies over ~55 APIs<br/>counts + sampled script hosts"]
    BR["bridge.ts — ISOLATED world<br/>validates + rate-limits<br/>Permissions API snapshot"]
    INS -->|"postMessage key __quietweb_instr_v1"| BR
  end
  subgraph bg["Service worker"]
    IDX["index.ts — registers every listener synchronously"]
    NET["network.ts"]
    CMD["commands.ts — single settings writer"]
    BLK["blocking.ts — serialised rule application"]
    CK["cookies.ts — chrome.cookies, never copies values"]
    DS["dataset.ts — optional validated updates"]
    ST["store.ts — sessions Map, hydration gate, debounced flush"]
    UI2["ui.ts — port subscriptions"]
  end
  subgraph core["src/core (pure)"]
    CL["classifier"]; SE["session"]; FP["fingerprint"]; CO["cookies"]; SC["score"]; RU["rules"]; RE["report"]; RC["recommendations"]; DC["datasetCompiler"]
  end
  BR -->|"cs:hello / cs:fp / cs:perm"| CMD
  NET --> ST
  CMD --> ST
  ST --> SE
  SE --> CL
  CMD --> SC & RE
  BLK --> RU
  ST -->|"IndexedDB"| IDB[(sessions · snapshots · trackerStats · kv)]
  UI2 --> P["Popup / Side panel / Dashboard"]
```

## Request lifecycle

```mermaid
sequenceDiagram
  participant Page
  participant Chrome as Chrome network + DNR
  participant SW as Service worker
  participant UI
  Page->>Chrome: GET https://ads.tracker.example/x.js?uid=…
  Chrome->>SW: webRequest.onBeforeRequest (tabId, url, type, initiator)
  SW->>SW: classify host (longest suffix) · sanitise path (drop query) · local rule match
  Chrome-->>Page: blocked by DNR ruleset
  Chrome->>SW: onErrorOccurred net::ERR_BLOCKED_BY_CLIENT
  SW->>SW: ruleMatch present → state "blocked" (else "blocked_other")
  SW-->>UI: throttled port update (summary 300 ms / full 500 ms)
  SW->>SW: debounced IndexedDB flush (1.5 s) + 1 min alarm
```

## Key decisions (and why)

| Decision | Rationale |
|---|---|
| **Listeners registered synchronously; store buffers until hydrated** | MV3 workers are suspended after ~30 s idle. Events that wake the worker arrive before IndexedDB has loaded, so they are queued (`store.run`) and replayed after hydration rather than lost. |
| **IndexedDB, not `chrome.storage`** | Sessions can hold thousands of records. IDB handles size and structured data and allows indexes for retention. Settings stay in `chrome.storage.local` so every context sees changes. |
| **Ring buffer with exact counters** | Memory is bounded (`maxRequestsPerTab`, default 1500) without making the numbers lie: counters and per-domain stats are never trimmed. |
| **"Blocked" = `ERR_BLOCKED_BY_CLIENT` **and** a local rule match** | DNR does not tell an extension which rule fired without `declarativeNetRequestFeedback` (debug only). A client block without a QuietWeb match is attributed to another blocker. A match that still loaded is shown as *matched, not blocked*. |
| **Static rulesets per category + dynamic/session rules** | Static rules (one per organisation, `excludedInitiatorDomains` for the same organisation, `excludedRequestDomains` for essential services) scale to thousands of domains within quota. User intent lives in a small set of dynamic rules with explicit priorities: pause 200 > allowlist 100 > unblock 50 > custom allow 45 > custom block 40 > tracker block 30 > category 1. Pauses use **session** rules so they cannot outlive the browser session. |
| **Optional host permissions + dynamic content-script registration** | Blocking needs no host access: the static DNR rulesets apply everywhere. Network monitoring, fingerprinting and cookie analysis need it, because Chrome only reports webRequest events for hosts the extension may access. Access is opt-in, and until it is granted the UI shows the site as needing permission rather than reporting an empty page as clean. |
| **Main-world Proxies that only count** | Instrumentation must see page calls but must not change behaviour or leak data. It wraps getters, methods and constructors, records counts and the script host from a sampled stack, and posts aggregated batches once per second. Return values are never inspected. |
| **Untrusted content messages** | Anything from a page can be forged. Messages are zod-validated, API keys are whitelisted, values are bounded and each tab is rate-limited to 40 messages per second. UI commands are accepted only from the extension's own origin. |
| **Split incognito** | Incognito gets its own worker and IndexedDB, which are discarded with the incognito session. It stays off unless the user enables it. |
| **One shared dataset compiler** | `datasetCompiler.ts` runs in Node at build time (native type stripping) and inside the extension for opt-in updates, so both paths validate and transform identically. |
| **Same-entity handling** | `fbcdn.net` on `facebook.com` is third-party by eTLD+1 but not a *different company*. It is counted as first-party for scoring and blocking (static rules exclude same-organisation initiators). |

## Known architectural limitation

UI pages classify with the **bundled** dataset, while the worker uses an **updated** dataset if the user downloaded one. Session data shown in the UI was classified by the worker, so this only affects the UI's own look-ups (e.g. the tracker-frequency view).
