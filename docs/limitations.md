# Limitations (honest list)

**What an extension cannot see**
- Server-to-server data sharing, tracking after sign-in, data sent by first-party code to its own servers.
- Network-level fingerprinting (IP address, TLS/HTTP2 fingerprints).
- Requests from service workers (no tab id), and requests made before QuietWeb's worker woke or before installation. These are counted as *unattributed* in diagnostics.
- Instrumentation runs in page frames only. Web Workers, Worklets and `about:blank` frames created before injection are not observed. A page script that runs before `document_start` injection completes (rare) can escape it.
- Chrome Web Store pages, `chrome://` pages and other extensions are off-limits by design.

**Accuracy**
- Classification is only as good as the Disconnect list and QuietWeb's curated service catalogue. Unknown domains are shown as *unclassified*, never as harmless or harmful.
- Rule matching for the "matched" label is a local mirror of DNR semantics, so edge cases can differ. That is why "blocked" also requires Chrome's `ERR_BLOCKED_BY_CLIENT`.
- Script attribution uses sampled stack traces. Bundled or inlined third-party code is attributed to whoever served it.
- The fingerprint-entropy figures on the landing page are rough estimates for illustration.

**Product**
- Chromium-only (Chrome 121+). Firefox/Safari would need different blocking and instrumentation.
- UI pages use the bundled dataset for their own look-ups even if the worker uses a downloaded update.
- The tracker dataset is **CC BY-NC-SA 4.0**: QuietWeb cannot be distributed commercially with this data.
- The before/after comparison reloads the tab, so pages with non-deterministic ads vary run to run.
- Not yet verified on this development machine: the Playwright end-to-end suite (Playwright's Chromium could not start here; see testing.md).
