# Troubleshooting

| Symptom | Cause / fix |
|---|---|
| "QuietWeb does not have access to this site" | Host access not granted. Click *Allow* in the popup or welcome page, or `chrome://extensions → QuietWeb → Site access → On all sites`. |
| `chrome://extensions` shows "You need to request host permissions in the manifest file in order to be notified about requests from the webRequest API" | Harmless. QuietWeb started before you allowed it to observe websites. Allow access as above, clear the error with the bin icon and reload the extension. It does not come back once access is granted. |
| Fingerprinting section says instrumentation inactive | Access not granted, instrumentation disabled in Settings, or the page was open before installation: reload it. |
| "This page cannot be analysed" | `chrome://`, Web Store, extension or `file://` pages. For local files enable *Allow access to file URLs*. |
| Score says *Not enough activity* | Fewer than 3 requests or under 1.5 s observed. Wait or reload. |
| A site breaks | Popup → turn protection off for this site, or pause for 15 min. Check *Dashboard → Protection* for custom rules and conflicts. |
| Trackers counted as "blocked by something else" | Another extension or Chrome's own blocking blocked them. QuietWeb only claims blocks its own rules match. |
| Rules failed to apply | *Dashboard → Protection* shows the error and rule counts. Chrome's dynamic-rule limit is 30,000; reduce custom rules. |
| `*.localhost` lab not loading | Use Chrome (it resolves `*.localhost` itself) and check that `npm run lab` is running on port 7300. |
| Data looks stale after an update | Reload the extension. Sessions are revived from IndexedDB, and corrupted records are dropped (see *Settings → Diagnostics*). |
| Storage full | Delete old snapshots or shorten retention. The worker automatically trims records when the quota is hit. |
| Playwright `spawn UNKNOWN` / side-by-side error on Windows | Playwright's Chromium cannot start on that machine. Reinstall with `npx playwright install --force chromium` and make sure the Microsoft Visual C++ runtime is present. |
