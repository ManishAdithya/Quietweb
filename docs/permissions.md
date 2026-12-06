# Permissions

| Permission | Why | Without it |
|---|---|---|
| `webRequest` | Observe request URLs, types, initiators and outcomes (no bodies or headers) | — required (only reports sites with host access) |
| `webNavigation` | Detect page loads, SPA route changes, back/forward-cache restores | — required |
| `declarativeNetRequest` | Block trackers inside Chrome's network stack | — required |
| `storage` | Settings | — required |
| `cookies` | Read cookie **metadata** for the current page and remove cookies on request | — required (only works with host access) |
| `scripting` | Register the fingerprinting content scripts at runtime | — required |
| `alarms` | Persist flushes, retention clean-up, pause expiry across worker suspension | — required |
| `sidePanel` | Live side panel | — required |
| `optional_host_permissions: <all_urls>` | See request events for a site (Chrome only reports `webRequest` events for hosts the extension may access), inject the instrumentation, read cookies | **Opt-in.** Tracker blocking still works. Monitoring, scoring, fingerprinting and cookie analysis are unavailable, and the UI says the site needs permission. Chrome logs a harmless "You need to request host permissions…" warning on `chrome://extensions` while access is not granted. |

Not requested: `tabs` (URLs come from webRequest/webNavigation), `history`, `declarativeNetRequestFeedback`, `<all_urls>` as a required permission, `unlimitedStorage`.

## Incognito

`"incognito": "split"`. QuietWeb is disabled in incognito until the user enables it in `chrome://extensions`. Then it runs a separate worker with its own IndexedDB, which Chrome discards when the incognito session ends.

## Page permissions (the Permissions view)

QuietWeb reports, per site and frame:

- **State** from `navigator.permissions.query` — granted / denied / prompt — or **Unsupported** / **Unknown** where the browser does not expose it. QuietWeb never guesses.
- **Permissions-Policy**, i.e. whether the document is even allowed to request the feature (`document.permissionsPolicy` / `featurePolicy`).
- **Observed use** — calls to getUserMedia, geolocation, Notification.requestPermission, clipboard and so on, captured by the instrumentation.
