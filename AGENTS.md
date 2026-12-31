# AGENTS.md

Guidelines for contributors and coding agents working in `Nabladex/Pokerole_Live`.

## Runtime & Dependencies

Use **Node.js 24 LTS (`>=24.15.0`)**, tracked in `.node-version` (`24`) and enforced via `engines.node` in `package.json`.

Install dependencies using `npm ci` to match CI and avoid unintended edits to `package-lock.json`.

## Verification Commands

Run the exact four verification commands executed by `.github/workflows/ci.yml` (which gates pull requests targeting `main` and supports manual `workflow_dispatch` runs) before pushing changes:

1. **Typecheck**
   ```bash
   npx tsc -b
   ```
   Compiles all TypeScript project references (`tsconfig.app.json`, `tsconfig.node.json`, and `tsconfig.test.json`).

2. **Lint**
   ```bash
   npm run lint:ci
   ```
   Runs `oxlint --max-warnings=182` using `.oxlintrc.json` (including `react`, `typescript`, `oxc`, and `jsx-a11y` rules), matching the warning ratchet enforced in `.github/workflows/deploy.yml`. Use `npm run lint` for exploratory local inspection without a warning cap. When fixing pre-existing warnings, lower `--max-warnings` in `package.json` to lock in progress (check `package.json` as the authoritative value when limits change).

3. **Unit tests**
   ```bash
   npm test
   ```
   Runs the Vitest suite (`vitest run`).

4. **Production build & eager bundle budget check**
   ```bash
   npm run build
   ```
   Runs `tsc -b && vite build && node scripts/check-eager-bundle.mjs`, enforcing the eager JS bundle gzip budgets (200 kB total, 75 kB per chunk; check `scripts/check-eager-bundle.mjs` for authoritative values), ensuring lazy domain/Firebase chunks stay out of the eager entry bundle, verifying `engine-shared-*.js` raw size (`<= 25 kB`) and combat-sentinel isolation, and checking lazy chunk static-import closures and non-combat chunk isolation (including `abilities-*` and combat engine detachment) even if `npm test` ran first on a clean checkout.

> Tip: Run these commands sequentially locally (`npx tsc -b && npm run lint:ci && npm test && npm run build`) if your environment has limited CPU to avoid test timeouts from concurrent runs.

5. **Firestore Security Rules emulator tests** (when `firestore.rules`, `firebase.json`, or `scripts/test-firestore-rules.mjs` change; requires Java 25 for `firebase-tools` v16+)
   ```bash
   npx --no-install firebase emulators:exec --project pokerole-live-rules-test --only firestore "node --test scripts/test-firestore-rules.mjs"
   ```
   Matches `.github/workflows/firestore-rules.yml`.

## Additional Workflows

- `.github/workflows/firestore-rules.yml` runs Firestore Security Rules emulator tests (`scripts/test-firestore-rules.mjs`) when `firestore.rules` or related files change.
- `.github/workflows/deploy.yml` is the single `push` pipeline for `main`, running `npm run lint:ci`, `npm run build` (including `tsc -b` and eager bundle budget checks), and `npm test` before deploying to GitHub Pages.
- `.github/workflows/release.yml` triggers on tag pushes (`v*`, `beta-*`, `alpha-*`) and manual `workflow_dispatch` runs to run `npm run lint:ci`, `npm run build` (before `npm test`, matching `.github/workflows/deploy.yml` so `dist/`-dependent tests execute), `npm test`, attest build provenance, and publish a GitHub Release.

## Project Guardrails

- Preserve Pokérole Corebook v3.0 ITA game rules and Master free override behavior.
- Keep all UI copy in Italian unless explicitly requested otherwise.
- Maintain backward compatibility with existing `localStorage`, Firestore, and JSON snapshot data formats.
- Do not weaken or disable rules in `.oxlintrc.json`, `tsconfig.json`, `scripts/check-eager-bundle.mjs`, or Vitest suites.
