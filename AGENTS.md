# AGENTS.md

Guidelines for contributors and coding agents working in `Nabladex/Pokerole_Live`.

## Dependencies

Install dependencies using `npm ci` (Node.js 22) to match CI and avoid unintended edits to `package-lock.json`.

## Verification Commands

Run the exact four verification commands executed by `.github/workflows/ci.yml` before pushing changes:

1. **Typecheck**
   ```bash
   npx tsc -b
   ```
   Compiles all TypeScript project references (`tsconfig.app.json`, `tsconfig.node.json`, and `tsconfig.test.json`).

2. **Lint**
   ```bash
   npm run lint:ci
   ```
   Runs `oxlint --max-warnings=157` using `.oxlintrc.json` (including `react`, `typescript`, `oxc`, and `jsx-a11y` rules), matching the warning ratchet enforced in `.github/workflows/deploy.yml`. Use `npm run lint` for exploratory local inspection without a warning cap. When fixing pre-existing warnings, lower `--max-warnings` in `package.json` to lock in progress.

3. **Unit tests**
   ```bash
   npm test
   ```
   Runs the Vitest suite (`vitest run`).

4. **Production build & eager bundle budget check**
   ```bash
   npm run build
   ```
   Runs `tsc -b && vite build && node scripts/check-eager-bundle.mjs`, enforcing the eager JS bundle gzip budgets (200 kB total, 100 kB per chunk) and ensuring lazy domain/Firebase chunks stay out of the eager entry bundle.

> Tip: Run these commands sequentially locally (`npx tsc -b && npm run lint:ci && npm test && npm run build`) if your environment has limited CPU to avoid test timeouts from concurrent runs.

## Additional Workflows

- `.github/workflows/firestore-rules.yml` runs Firestore Security Rules emulator tests (`scripts/test-firestore-rules.mjs`) when `firestore.rules` or related files change.
- `.github/workflows/deploy.yml` runs `npm run lint:ci`, builds, tests, and deploys `main` to GitHub Pages.

## Project Guardrails

- Preserve Pokérole Corebook v3.0 ITA game rules and Master free override behavior.
- Keep all UI copy in Italian unless explicitly requested otherwise.
- Maintain backward compatibility with existing `localStorage`, Firestore, and JSON snapshot data formats.
- Do not weaken or disable rules in `.oxlintrc.json`, `tsconfig.json`, `scripts/check-eager-bundle.mjs`, or Vitest suites.
