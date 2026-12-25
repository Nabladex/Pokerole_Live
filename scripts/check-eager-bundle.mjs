import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const indexHtmlPath = path.join(distDir, 'index.html');

const MAX_EAGER_TOTAL_GZIP_BYTES = 200 * 1024;
const MAX_EAGER_CHUNK_GZIP_BYTES = 100 * 1024;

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
  /MasterItemRestDialog/i,
  /ArenaTab/i,
  /MasterTab/i,
  /TeamTab/i,
  /MapTab/i,
  /ContestView/i,
  /arenaActions/i,
  /progressionActions/i,
  /contestActions/i,
  /pcBoxActions/i,
  /multiBattle/i,
  /outOfCombat/i,
];

const uniqueRefs = [...new Set(eagerTagMatches.map((m) => m[1]))];
const violations = [];
for (const ref of uniqueRefs) {
  for (const pattern of forbiddenPatterns) {
    if (pattern.test(ref)) {
      violations.push({ ref, pattern: pattern.source });
    }
  }
}

if (violations.length > 0) {
  console.error(
    '[check-eager-bundle] Forbidden eager domain / Firebase chunk detected in dist/index.html:',
  );
  for (const v of violations) {
    console.error(`  - ${v.ref} (matched /${v.pattern}/i)`);
  }
  process.exit(1);
}

let totalGzipBytes = 0;
let largestChunk = { ref: '', gzipBytes: 0 };
const missingFiles = [];

for (const ref of uniqueRefs) {
  const relPath = ref.replace(/^\.?\//, '');
  const assetPath = path.join(distDir, relPath);
  if (!fs.existsSync(assetPath)) {
    missingFiles.push(ref);
    continue;
  }
  const content = fs.readFileSync(assetPath);
  const gzipBytes = zlib.gzipSync(content).length;
  totalGzipBytes += gzipBytes;
  if (gzipBytes > largestChunk.gzipBytes) {
    largestChunk = { ref, gzipBytes };
  }
}

if (missingFiles.length > 0) {
  console.error('[check-eager-bundle] Missing eager JS assets referenced in dist/index.html:');
  for (const ref of missingFiles) {
    console.error(`  - ${ref}`);
  }
  process.exit(1);
}

const formatKb = (bytes) => `${(bytes / 1024).toFixed(2)} kB`;
const budgetErrors = [];

if (totalGzipBytes > MAX_EAGER_TOTAL_GZIP_BYTES) {
  budgetErrors.push(
    `Total eager JS gzip size ${formatKb(totalGzipBytes)} exceeds budget ${formatKb(MAX_EAGER_TOTAL_GZIP_BYTES)}.`,
  );
}
if (largestChunk.gzipBytes > MAX_EAGER_CHUNK_GZIP_BYTES) {
  budgetErrors.push(
    `Largest eager JS chunk ${largestChunk.ref} (${formatKb(largestChunk.gzipBytes)}) exceeds budget ${formatKb(MAX_EAGER_CHUNK_GZIP_BYTES)}.`,
  );
}

if (budgetErrors.length > 0) {
  console.error('[check-eager-bundle] Eager bundle size budget exceeded:');
  for (const err of budgetErrors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(
  `[check-eager-bundle] OK: ${uniqueRefs.length} eager JS tags checked in dist/index.html ` +
    `(total gzip: ${formatKb(totalGzipBytes)} <= 200 kB, ` +
    `largest: ${largestChunk.ref} ${formatKb(largestChunk.gzipBytes)} <= 100 kB, ` +
    `zero forbidden domain / Firebase chunks).`,
);
