---
description: TypeScript conventions
paths:
  - "src/**/*.ts"
  - "test/**/*.ts"
---

- `tsconfig` is strict with `noUncheckedIndexedAccess`, `verbatimModuleSyntax` and `erasableSyntaxOnly`: use `import type`, relative imports end in `.ts`, no enums/namespaces/parameter properties. No `any`.
- Tests run directly under Node's type stripping, so files under test and everything they import (`src/domain/logic.ts`, `src/domain/units.ts`, `src/domain/types.ts`) must not touch `document`, `window` or IndexedDB at import time.
- Pure logic goes in `src/domain/logic.ts` / `src/domain/units.ts` with tests in `test/<layer>/*.test.ts` (`node:test`, `node:assert/strict`).
- DB access goes through `src/storage/db.ts`. Use `putMany` when several records must change atomically.
- Match surrounding style: small functions, no unnecessary comments, no new abstractions without a second use.
