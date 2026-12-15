# Security and threat model

## What the app protects
Personal training and bodyweight data. It is health-adjacent and private, so the design goal is that **it never leaves the device unless you export it**.

## Design
- No server, accounts, analytics or telemetry. Hosting serves static code only.
- Content-Security-Policy (meta tag): `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`. `connect-src 'none'` makes the browser block any network request the app code might make, so "no network" is enforced, not just intended.
- No third-party scripts, fonts or CDNs. Zero runtime dependencies.
- No credentials or tokens are stored anywhere.
- User text is rendered only via text nodes / `textContent` (`h()` in `src/ui/dom.ts`). ESLint forbids `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval` and `new Function`.
- Inline `style` attributes are not used (CSP `style-src 'self'`); the chart is styled through CSS classes.
- The service worker only caches the app shell, uses a versioned cache, and updates only when you tap "Reload", so new code never replaces a running workout.

## Untrusted input: backup files
Imports are treated as hostile until validated (`src/format/backup.ts`, `src/format/validate.ts`):
- size cap (25 MB) and record cap (200,000);
- must be valid JSON with `app: "workout-poc"` and a known `schemaVersion` (newer versions are refused, older ones are migrated);
- every record is checked field by field (types, enums, ranges, string lengths, unique ids);
- only whitelisted meta keys are accepted, and meta is never imported;
- validation finishes before anything is written; a safety snapshot is taken before every merge or replace; replace is a single atomic transaction.

CSV export neutralises spreadsheet formula injection: text cells starting with `=`, `+`, `-`, `@`, tab or CR are prefixed with `'`.

## Threats and residual risk
| Threat | Mitigation | Residual |
|---|---|---|
| XSS via exercise names, notes or imported data | Text-node rendering, CSP, lint rules, import validation | Low |
| Data exfiltration by compromised code | `connect-src 'none'`, no third-party code | A malicious update to your own deploy could change the CSP; you control the deploy |
| Data loss (cleared site data, browser fault, lost phone) | Exported backups, local snapshots, persistence request | **Real.** Snapshots live in the same browser profile; only exported files survive. The app says so |
| Malicious or corrupt backup file | Validation, snapshot-before-import | Low |
| Supply chain | Zero runtime deps; dev deps only; lockfile; `npm audit --omit=dev` in CI | Dev tooling has known moderate advisories (lint toolchain); it is not shipped |
| Device theft | Not addressed: data is not encrypted at rest (relies on the device lock) | Accepted. Backup encryption was deliberately left out (forgotten passphrase = data loss) |
| Public hosting abuse | The host serves code only; there is no shared database for visitors to touch | None |

## Reporting
This is a personal project. If you find a problem, open an issue in the repository.
