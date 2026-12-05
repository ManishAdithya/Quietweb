# Tracker dataset & licensing

| | |
|---|---|
| Source | Disconnect tracking protection list, `services.json` — https://github.com/disconnectme/disconnect-tracking-protection |
| Pinned commit | `a4b8ad2ec0e87611f4679114b97153454ffe0b9e` (2026-12-02) |
| Licence | **CC BY-NC-SA 4.0** — attribution required, non-commercial, share-alike |
| Attribution | Tracker classifications © Disconnect, Inc. |
| Compiled | 1,798 organisations · 4,034 domains · 61 curated services |
| Rulesets | advertising 1,181 · analytics 326 · social 15 (off by default) · fingerprinting 280 · cryptomining 14 |

## Pipeline

```mermaid
flowchart LR
  V["data/vendor/disconnect-services.json<br/>+ disconnect-meta.json"] --> C["src/core/datasetCompiler.ts"]
  S["data/services.json<br/>(curated CDN/payment/auth/api/content)"] --> C
  L["data/lab-trackers.json<br/>(synthetic, *.localhost only)"] --> C
  C --> T["src/generated/trackers.json<br/>(lookup table, bundled)"]
  C --> R["public/rules/*.json<br/>(static DNR rulesets)"]
```

- **Versioning:** `disconnect-<date>-<commit>+services-<version>`, shown in the UI and in every report.
- **Offline:** the compiled table and rulesets are bundled, so nothing is fetched at runtime by default.
- **Safe updates (opt-in):** *Settings → Dataset → Check for update* downloads the list from the pinned GitHub path. The update must pass a size cap, schema validation, compilation by the same compiler and a plausibility check (entry count within 0.5×–3× of the bundled data) before it replaces the lookup table. Static DNR rulesets stay bundled, because extensions cannot replace them at runtime. One click restores the bundled data.
- **Refresh at build time:** `npm run dataset -- --fetch` updates the vendored copy and records the new commit.
- **Mapping:** Disconnect categories map to QuietWeb categories (Advertising, Analytics, Social, FingerprintingInvasive/General, Cryptomining). Email-tracking lists are skipped because they do not apply to web pages. Invalid domains are dropped and counted.
- **Synthetic data:** `data/lab-trackers.json` only matches `*.localhost`, which cannot exist on the public web, and is labelled *synthetic* everywhere it appears.
