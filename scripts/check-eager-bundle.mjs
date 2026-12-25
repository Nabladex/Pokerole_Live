import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const indexHtmlPath = path.join(rootDir, 'dist', 'index.html');

if (!fs.existsSync(indexHtmlPath)) {
  console.error(
    `[check-eager-bundle] Missing ${indexHtmlPath}. Run "vite build" first.`,
  );
  process.exit(1);
}

const html = fs.readFileSync(indexHtmlPath, 'utf8');
const eagerTagMatches = [
  ...html.matchAll(
    /<(?:script\b[^>]*\bsrc|link\b[^>]*\brel=["']modulepreload["'][^>]*\bhref)=["']([^"']+)["'][^>]*>/gi,
  ),
];

const forbiddenPatterns = [
  /vendor-firebase/i,
  /roomService/i,
  /liveRoomRuntime/i,
  /LiveRoomDialog/i,
];

const violations = [];
for (const match of eagerTagMatches) {
  const ref = match[1];
  for (const pattern of forbiddenPatterns) {
    if (pattern.test(ref)) {
      violations.push({ ref, pattern: pattern.source });
    }
  }
}

if (violations.length > 0) {
  console.error(
    '[check-eager-bundle] Forbidden eager Live Room / Firebase chunk detected in dist/index.html:',
  );
  for (const v of violations) {
    console.error(`  - ${v.ref} (matched /${v.pattern}/i)`);
  }
  process.exit(1);
}

console.log(
  `[check-eager-bundle] OK: ${eagerTagMatches.length} eager JS tags checked in dist/index.html (zero vendor-firebase / roomService / liveRoomRuntime / LiveRoomDialog references).`,
);
