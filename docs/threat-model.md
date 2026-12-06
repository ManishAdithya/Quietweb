# Threat model & privacy guarantees

## Data handling

```mermaid
flowchart LR
  Page["Page (untrusted)"] -->|"counts only, validated"| SW
  Net["Request metadata"] -->|"host, sanitised path, type, outcome<br/>NO query, body, headers, cookie values"| SW["Service worker"]
  SW --> IDB[("IndexedDB<br/>local, retention-limited")]
  SW -.->|"only if user clicks 'Check for update'"| GH["raw.githubusercontent.com<br/>(public dataset)"]
  IDB --> UI["Extension pages"]
  UI -->|"user-initiated download"| File["JSON / HTML report"]
```

| Guarantee | How it is enforced |
|---|---|
| Weekly counts only | Once a day the extension POSTs this week's totals to `https://quietweb.vercel.app/api/report`: a random install ID, trackers blocked, number of distinct websites (counted locally from one-way hashes that are never sent), pages, the five most common tracking companies and the version. No URLs, site names, cookies or page content. On by default; **Settings → Weekly counts** turns it off and nothing is sent. The server validates every field, stores only those counts (not the IP address) and keeps one row per install per week. The CSP `connect-src 'self' https://raw.githubusercontent.com https://quietweb.vercel.app` makes any other network call from extension pages impossible. The hosting provider may keep standard short-lived request logs. |
| No query strings, bodies or headers | `sanitizeUrl`/`sanitizePath` keep only origin and path, and mask email/ID/token-like segments. Unit tests assert that secrets never appear in serialised sessions. |
| No cookie values | `RawCookie` has no `value` field. Reports strip `storeId`. Tests assert this. |
| Bounded retention | Snapshots and tracker statistics expire (default 30 days, configurable). Live sessions are pruned when tabs close. Tracker statistics store counts per domain, never which sites. |
| User can erase everything | *Settings → Clear all data* empties IndexedDB and resets rules. |

## Threats considered

| Threat | Mitigation |
|---|---|
| Malicious page forges instrumentation messages to poison the score | Bridge validates against a whitelist of API keys with bounded values, and rate-limits each tab (40 msg/s). Forging can only *raise* the observed exposure of the forging page itself. It cannot touch other tabs, settings or rules. |
| Page or other extension sends commands (e.g. disable protection) | `onMessage` accepts commands only when `sender.origin` is the extension's own origin. Every command is zod-validated. External messaging is not enabled. |
| XSS in extension UI via hostile hostnames/cookie names | React escapes by default. No `dangerouslySetInnerHTML`. The HTML report escapes every value and carries `default-src 'none'`. Tests cover hostile input. |
| Instrumentation detectable or breaking pages | Proxies preserve `this`, return values and `toString` behaviour. Exceptions in QuietWeb code are swallowed. Instrumentation can be turned off in Settings. |
| Malicious dataset update | Off by default and manual. Fetched from a fixed GitHub URL, size-capped, schema-validated and plausibility-checked (0.5×–3× the bundled entry count), then compiled by the same code as the build. Reset to bundled is one click. |
| Over-blocking breaks sites | Essential services are excluded from rulesets. Social is off by default. Per-site disable, temporary pause and allowlist are available, and pause uses session rules that expire automatically. |
| Storage quota exhaustion | Flush catches `QuotaExceededError` and halves retained records. Snapshot saves report a clear error. |
| Restricted pages (chrome://, Web Store) | Detected and explained. No attempt to bypass. |

## Out of scope

Server-side tracking, network-level fingerprinting (IP, TLS/JA3), tracking inside Web Workers/Worklets, and anything a compromised browser does.
