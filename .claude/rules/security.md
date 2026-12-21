---
description: Security rules for all source and HTML
paths:
  - "src/**"
  - "index.html"
---

- Never use `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write` or `eval`/`new Function`. Render user text with `textContent` or text nodes (`h()` in `src/ui/dom.ts` does this).
- Do not set the `style` attribute from JS or HTML (CSP `style-src 'self'`); use CSS classes. CSSOM property writes are fine.
- CSP stays strict: `default-src 'self'`, `connect-src 'none'`, no third-party scripts, fonts or CDNs. All assets are self-hosted.
- Treat imported backup files as untrusted: validate shape, types, ranges and size, and reject unknown `schemaVersion`, before writing anything.
- Never store tokens/credentials. Never add analytics or telemetry.
- Surface storage and backup failures to the user; do not swallow them silently.
