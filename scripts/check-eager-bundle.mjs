import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const defaultDistDir = path.join(rootDir, 'dist');

export const MAX_EAGER_TOTAL_GZIP_BYTES = 200 * 1024;
export const MAX_EAGER_CHUNK_GZIP_BYTES = 75 * 1024;
export const MAX_STARTUP_DATA_GZIP_BYTES = 150 * 1024;

export const REQUIRED_SPLIT_DATA_FILES = [
  'pokedex-core.json',
  'pokedex-details.json',
  'moves-core.json',
  'moves-details.json',
  'abilities-core.json',
  'abilities-details.json',
  'items-core.json',
  'typeChart.json',
];

export const STARTUP_DATA_FILES = [
  'pokedex-core.json',
  'moves-core.json',
  'abilities-core.json',
  'items-core.json',
  'typeChart.json',
];

export const FORBIDDEN_RAW_DATA_FILES = [
  'pokedex.json',
  'moves.json',
  'abilities.json',
  'items.json',
];

export const FORBIDDEN_EAGER_PATTERNS = [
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

export const FORBIDDEN_EAGER_CONTENT_PATTERNS = [
  /data:image\/webp;base64,/i,
  /exportLiveRoomSnapshotJson/,
  /pokerole-live-room-snapshot/,
];

export const FORBIDDEN_ENTRY_CONTENT_PATTERNS = [
  /createDefaultRoomMapState/,
  /normalizeRoomMapState/,
  /map_borgo_estivo/,
  /compressMapImageFile/,
  /compressAvatarImageFile/,
  /Spazio immagini stanza insufficiente/,
];

const formatKb = (bytes) => `${(bytes / 1024).toFixed(2)} kB`;

function isNonEmptyJsonCollection(value) {
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (value !== null && typeof value === 'object') {
    return Object.keys(value).length > 0;
  }
  return false;
}

function getHtmlAttribute(tag, attrName) {
  const regex = new RegExp(
    `\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>\`]+))`,
    'i',
  );
  const match = tag.match(regex);
  if (!match) return null;
  return match[1] ?? match[2] ?? match[3] ?? null;
}

export function extractStylesheetHrefs(html) {
  const hrefs = [];
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0];
    const rel = getHtmlAttribute(tag, 'rel');
    if (!rel) continue;
    const relTokens = rel.trim().toLowerCase().split(/\s+/);
    if (!relTokens.includes('stylesheet')) continue;
    const href = getHtmlAttribute(tag, 'href');
    if (href && href.trim().length > 0) {
      hrefs.push(href.trim());
    }
  }
  return [...new Set(hrefs)];
}

function isExternalUrl(href) {
  return /^(?:https?:)?\/\//i.test(href);
}

export function checkBuildIntegrity(
  distDir = defaultDistDir,
  {
    maxEagerTotalGzipBytes = MAX_EAGER_TOTAL_GZIP_BYTES,
    maxEagerChunkGzipBytes = MAX_EAGER_CHUNK_GZIP_BYTES,
    maxStartupDataGzipBytes = MAX_STARTUP_DATA_GZIP_BYTES,
  } = {},
) {
  const errors = [];
  const indexHtmlPath = path.join(distDir, 'index.html');

  if (!fs.existsSync(indexHtmlPath)) {
    errors.push(
      `[check-eager-bundle] Missing ${indexHtmlPath}. Run "vite build" first.`,
    );
    return {
      ok: false,
      errors,
      summary: '',
    };
  }

  const html = fs.readFileSync(indexHtmlPath, 'utf8');
  const eagerTagMatches = [
    ...html.matchAll(
      /<(?:script\b[^>]*\bsrc|link\b[^>]*\brel=["']modulepreload["'][^>]*\bhref)=["']([^"']+)["'][^>]*>/gi,
    ),
  ];

  const entryScriptMatches = [
    ...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi),
  ];
  const entryScriptRefs = new Set(entryScriptMatches.map((m) => m[1]));

  const uniqueRefs = [...new Set(eagerTagMatches.map((m) => m[1]))];
  const violations = [];
  for (const ref of uniqueRefs) {
    for (const pattern of FORBIDDEN_EAGER_PATTERNS) {
      if (pattern.test(ref)) {
        violations.push({ ref, pattern: pattern.source });
      }
    }
  }

  if (violations.length > 0) {
    errors.push(
      '[check-eager-bundle] Forbidden eager domain / Firebase chunk detected in dist/index.html:\n' +
        violations
          .map((v) => `  - ${v.ref} (matched /${v.pattern}/i)`)
          .join('\n'),
    );
  }

  let totalGzipBytes = 0;
  let largestChunk = { ref: '', gzipBytes: 0 };
  const missingJsFiles = [];
  const contentViolations = [];

  for (const ref of uniqueRefs) {
    const relPath = ref.split(/[?#]/)[0].replace(/^\.?\//, '');
    const assetPath = path.join(distDir, relPath);
    if (!fs.existsSync(assetPath)) {
      missingJsFiles.push(ref);
      continue;
    }
    const content = fs.readFileSync(assetPath);
    const gzipBytes = zlib.gzipSync(content).length;
    totalGzipBytes += gzipBytes;
    if (gzipBytes > largestChunk.gzipBytes) {
      largestChunk = { ref, gzipBytes };
    }

    const text = content.toString('utf8');
    for (const pattern of FORBIDDEN_EAGER_CONTENT_PATTERNS) {
      if (pattern.test(text)) {
        contentViolations.push({ ref, pattern: pattern.source });
      }
    }
    if (entryScriptRefs.has(ref)) {
      for (const pattern of FORBIDDEN_ENTRY_CONTENT_PATTERNS) {
        if (pattern.test(text)) {
          contentViolations.push({ ref, pattern: pattern.source });
        }
      }
    }
  }

  if (missingJsFiles.length > 0) {
    errors.push(
      '[check-eager-bundle] Missing eager JS assets referenced in dist/index.html:\n' +
        missingJsFiles.map((ref) => `  - ${ref}`).join('\n'),
    );
  }

  if (contentViolations.length > 0) {
    errors.push(
      '[check-eager-bundle] Forbidden content detected in eager JS assets:\n' +
        contentViolations
          .map((v) => `  - ${v.ref} (matched /${v.pattern}/)`)
          .join('\n'),
    );
  }

  const budgetErrors = [];
  if (totalGzipBytes > maxEagerTotalGzipBytes) {
    budgetErrors.push(
      `Total eager JS gzip size ${formatKb(totalGzipBytes)} exceeds budget ${formatKb(maxEagerTotalGzipBytes)}.`,
    );
  }
  if (largestChunk.gzipBytes > maxEagerChunkGzipBytes) {
    budgetErrors.push(
      `Largest eager JS chunk ${largestChunk.ref} (${formatKb(largestChunk.gzipBytes)}) exceeds budget ${formatKb(maxEagerChunkGzipBytes)}.`,
    );
  }

  if (budgetErrors.length > 0) {
    errors.push(
      '[check-eager-bundle] Eager bundle size budget exceeded:\n' +
        budgetErrors.map((err) => `  - ${err}`).join('\n'),
    );
  }

  // Validate split JSON outputs in dist/data/
  const distDataDir = path.join(distDir, 'data');
  const startupFileSet = new Set(STARTUP_DATA_FILES);
  const splitDataErrors = [];
  let startupDataGzipBytes = 0;

  for (const filename of REQUIRED_SPLIT_DATA_FILES) {
    const filePath = path.join(distDataDir, filename);
    if (!fs.existsSync(filePath)) {
      splitDataErrors.push(`Missing required split JSON file: data/${filename}`);
      continue;
    }

    const buffer = fs.readFileSync(filePath);
    let parsed;
    try {
      parsed = JSON.parse(buffer.toString('utf8'));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      splitDataErrors.push(
        `Invalid JSON in data/${filename}: ${message}`,
      );
      continue;
    }

    if (!isNonEmptyJsonCollection(parsed)) {
      splitDataErrors.push(
        `Split JSON file data/${filename} must contain a non-empty array or non-empty object.`,
      );
      continue;
    }

    if (startupFileSet.has(filename)) {
      startupDataGzipBytes += zlib.gzipSync(buffer).length;
    }
  }

  if (splitDataErrors.length > 0) {
    errors.push(
      '[check-eager-bundle] Split JSON integrity check failed:\n' +
        splitDataErrors.map((err) => `  - ${err}`).join('\n'),
    );
  }

  if (startupDataGzipBytes > maxStartupDataGzipBytes) {
    errors.push(
      '[check-eager-bundle] Startup JSON gzip budget exceeded:\n' +
        `  - Total startup JSON gzip size ${formatKb(startupDataGzipBytes)} exceeds budget ${formatKb(maxStartupDataGzipBytes)}.`,
    );
  }

  // Reject leftover unsplit raw source JSON files in dist/data/
  const leftoverRawFiles = FORBIDDEN_RAW_DATA_FILES.filter((filename) =>
    fs.existsSync(path.join(distDataDir, filename)),
  );
  if (leftoverRawFiles.length > 0) {
    errors.push(
      '[check-eager-bundle] Unexpected unsplit raw source JSON files in dist/data/:\n' +
        leftoverRawFiles.map((file) => `  - data/${file}`).join('\n'),
    );
  }

  // Verify local CSS stylesheet assets in dist/index.html
  const allStylesheetHrefs = extractStylesheetHrefs(html);
  const localStylesheetHrefs = allStylesheetHrefs.filter(
    (href) => !isExternalUrl(href),
  );
  const cssErrors = [];
  let totalCssGzipBytes = 0;

  if (localStylesheetHrefs.length === 0) {
    cssErrors.push(
      'No local stylesheet <link rel="stylesheet"> found in dist/index.html.',
    );
  } else {
    for (const href of localStylesheetHrefs) {
      const relPath = href.split(/[?#]/)[0].replace(/^\.?\//, '');
      const assetPath = path.join(distDir, relPath);
      if (!fs.existsSync(assetPath)) {
        cssErrors.push(`Missing local stylesheet asset: ${href}`);
        continue;
      }
      const content = fs.readFileSync(assetPath);
      if (content.length === 0) {
        cssErrors.push(`Local stylesheet asset is empty (0 bytes): ${href}`);
        continue;
      }
      totalCssGzipBytes += zlib.gzipSync(content).length;
    }
  }

  if (cssErrors.length > 0) {
    errors.push(
      '[check-eager-bundle] Stylesheet asset check failed:\n' +
        cssErrors.map((err) => `  - ${err}`).join('\n'),
    );
  }

  if (errors.length > 0) {
    return {
      ok: false,
      errors,
      summary: '',
      metrics: {
        eagerJsCount: uniqueRefs.length,
        eagerTotalGzipBytes: totalGzipBytes,
        largestChunk,
        startupDataGzipBytes,
        localStylesheetCount: localStylesheetHrefs.length,
        totalCssGzipBytes,
      },
    };
  }

  const summary =
    `[check-eager-bundle] OK: ${uniqueRefs.length} eager JS tags ` +
    `(total gzip: ${formatKb(totalGzipBytes)} <= ${formatKb(maxEagerTotalGzipBytes)}, ` +
    `largest: ${largestChunk.ref} ${formatKb(largestChunk.gzipBytes)} <= ${formatKb(maxEagerChunkGzipBytes)}, ` +
    `zero forbidden chunks), ` +
    `${REQUIRED_SPLIT_DATA_FILES.length} split JSON files ` +
    `(startup gzip: ${formatKb(startupDataGzipBytes)} <= ${formatKb(maxStartupDataGzipBytes)}, ` +
    `zero raw source JSON files), ` +
    `${localStylesheetHrefs.length} local CSS stylesheet(s) ` +
    `(gzip: ${formatKb(totalCssGzipBytes)}).`;

  return {
    ok: true,
    errors: [],
    summary,
    metrics: {
      eagerJsCount: uniqueRefs.length,
      eagerTotalGzipBytes: totalGzipBytes,
      largestChunk,
      startupDataGzipBytes,
      localStylesheetCount: localStylesheetHrefs.length,
      totalCssGzipBytes,
    },
  };
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isMainModule) {
  const result = checkBuildIntegrity(defaultDistDir);
  if (!result.ok) {
    for (const err of result.errors) {
      console.error(err);
    }
    process.exit(1);
  }
  console.log(result.summary);
}
