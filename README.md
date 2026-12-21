# Workout Log

A minimalist, local-first PWA for logging weighted calisthenics. Your data lives on your device, exports to plain JSON/CSV, and stays readable.

> A brutally fast weighted-calisthenics log that you own, can export, and can still read in ten years.

[Open the app](https://wpoc.vercel.app/) · [▶ Watch the demo](demo.gif)

## Features
**Logging (the core)**
- One-tap set logging with pre-filled values and large +/- steppers; undo; tap a set to edit it
- Your last 3 sessions shown on every exercise card while you train
- Real routines: sets, rep range, target RPE/load/rest, supersets, notes. Copied into each workout, so editing a routine never rewrites history
- Rest timer that starts automatically (skipped between superset partners) and records rest only when used
- Resume an unfinished workout after a crash; repeat your last workout; reorder, add or remove exercises mid-session; per-exercise, per-set and per-workout notes
- Screen stays on during a workout

**Progress**
- PRs that stay honest as your bodyweight changes: added weight, total load, est. 1RM on total load, reps at your common loads, longest hold. Assisted work ranks by lower assistance
- Session summary (working sets, duration, volume, PRs), exercise history with a progress chart
- Bodyweight log with trend and 7-day average; bodyweight is stored per session

**Data you own**
- JSON backup (share sheet on phone, download on desktop) and analysis-ready CSV (one row per set with bodyweight and total load)
- Restore from a backup: validated, merge (no duplicates) or replace, with a safety snapshot first
- Local safety snapshots in a separate database; read-only **viewer mode** to browse a phone backup on desktop

All weights are in **kg**. There is no lb support, by design.

## Quick start
Requires Node 22+.

```sh
npm install
npm run dev        # http://localhost:9999
```

| Command | What it does |
|---|---|
| `npm run dev` | Build, watch and serve `dist/` on port 9999 |
| `npm run build` | Production build into `dist/` |
| `npm run typecheck` | Strict TypeScript check |
| `npm run lint` | ESLint (includes security rules) |
| `npm test` | Unit tests (`node --test`) |
| `npm run check` | typecheck + lint + test + build |

Wake lock, install and offline need a secure context: `localhost` or HTTPS. To use it on your phone, deploy `dist/` to any static host (a manual GitHub Pages workflow is included). The host serves code only; your data never leaves the device.

**Branches:** day-to-day work goes to `dev`; CI runs on `dev` and `main` but nothing deploys from `dev`. To release, merge `dev` into `main` (PR, CI must be green); production deploys from `main`.

## Your data
Your data exists only on this device until you export a backup. See [docs/BACKUP_AND_RESTORE.md](docs/BACKUP_AND_RESTORE.md).

## Docs
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): stack, modules, flows
- [docs/DATA_MODEL.md](docs/DATA_MODEL.md): stores and field meanings
- [docs/BACKUP_AND_RESTORE.md](docs/BACKUP_AND_RESTORE.md): backup format, restore, snapshots, desktop viewer
- [docs/SECURITY.md](docs/SECURITY.md): threat model
- [docs/PLAN.md](docs/PLAN.md): phased plan, status and verification
- [docs/FITNESS_PRODUCT_CRITIQUE.md](docs/FITNESS_PRODUCT_CRITIQUE.md): the product critique that shaped the plan
- [CLAUDE.md](CLAUDE.md) and `.claude/rules/`: conventions for AI-assisted work
