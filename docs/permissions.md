# Permissions

| Permission | Why | Without it |
|---|---|---|
| `webRequest` | Observe request URLs, types, initiators and outcomes (no bodies or headers) | — required |
| `webNavigation` | Detect page loads, SPA route changes, back/forward-cache restores | — required |
| `declarativeNetRequest` | Block trackers inside Chrome's network stack | — required |
| `storage` | Settings | — required |
| `cookies` | Read cookie **metadata** for the current page and remove cookies on request | — required (only works with host access) |
| `scripting` | Register the fingerprinting content scripts at runtime | — required |
| `alarms` | Persist flushes, retention clean-up, pause expiry across worker suspension | — required |
| `sidePanel` | Live side panel | — required |
| `optional_host_permissions: <all_urls>` | Inject the instrumentation, read cookies for any site | **Opt-in.** Network monitoring, blocking and scoring still work. Fingerprinting and cookie sections explain that they are unavailable. |

Not requested: `tabs` (URLs come from webRequest/webNavigation), `history`, `declarativeNetRequestFeedback`, `<all_urls>` as a required permission, `unlimitedStorage`.

## Incognito

`"incognito": "split"`. QuietWeb is disabled in incognito until the user enables it in `chrome://extensions`. Then it runs a separate worker with its own IndexedDB, which Chrome discards when the incognito session ends.

## Page permissions (the Permissions view)

QuietWeb reports, per site and frame:

- **State** from `navigator.permissions.query` — granted / denied / prompt — or **Unsupported** / **Unknown** where the browser does not expose it. QuietWeb never guesses.
- **Permissions-Policy**, i.e. whether the document is even allowed to request the feature (`document.permissionsPolicy` / `featurePolicy`).
- **Observed use** — calls to getUserMedia, geolocation, Notification.requestPermission, clipboard and so on, captured by the instrumentation.
