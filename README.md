# Workout Log

A minimalist, local-first PWA for logging weighted calisthenics. Your data lives on your device, exports to plain JSON, and stays readable.

> A brutally fast weighted-calisthenics log that you own, can export, and can still read in ten years.

**Status:** Phase 0 prototype: fast active-workout logging, previous-session context, rest timer, undo, wake lock, bodyweight, JSON export. See [docs/PLAN.md](docs/PLAN.md) for what is next.

## Features (current)
- Start a routine or an empty workout; resume an unfinished one after a crash or tab kill
- Per-exercise prescription (sets x reps, RPE, rest) and your last 3 sessions shown while logging
- One-tap set logging with pre-filled values and large +/- steppers
- Auto rest timer, undo for logged or deleted sets, tap a set to edit it, warm-up marker
- Reorder, add (or create) and remove exercises mid-workout
- Assisted exercises (stored as negative load), added-weight exercises, reps and timed holds
- Bodyweight entry, screen wake lock, offline install (service worker)
- JSON backup via the Android share sheet (or a download on desktop)

All weights are in **kg**. There is no lb support, by design.

## Quick start
Requires Node 22+.

```sh
npm install
npm run dev        # http://localhost:8080
```

| Command | What it does |
|---|---|
| `npm run dev` | Build, watch and serve `dist/` on port 8080 |
| `npm run build` | Production build into `dist/` |
| `npm run typecheck` | Strict TypeScript check |
| `npm test` | Unit tests (`node --test`) |

Wake lock and the service worker need a secure context: `localhost` or HTTPS. To use it on your phone, deploy `dist/` to any static host (GitHub Pages, Cloudflare Pages). The host only serves code; your data never leaves the device.

## Your data
Your data exists only on this device until you export a backup. See [docs/BACKUP_AND_RESTORE.md](docs/BACKUP_AND_RESTORE.md).

## Docs
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): stack, modules, security model
- [docs/DATA_MODEL.md](docs/DATA_MODEL.md): stores and field meanings
- [docs/BACKUP_AND_RESTORE.md](docs/BACKUP_AND_RESTORE.md): backup format and safety
- [docs/PLAN.md](docs/PLAN.md): phased plan and verification
- [docs/FITNESS_PRODUCT_CRITIQUE.md](docs/FITNESS_PRODUCT_CRITIQUE.md): product critique that shaped the plan
- [CLAUDE.md](CLAUDE.md) and `.claude/rules/`: conventions for AI-assisted work
