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
export const MAX_ANY_JS_CHUNK_GZIP_BYTES = 100 * 1024;
export const MAX_STARTUP_DATA_GZIP_BYTES = 150 * 1024;
export const MAX_EN_STARTUP_DATA_GZIP_BYTES = 80 * 1024;
export const MAX_ENGINE_SHARED_RAW_BYTES = 25 * 1024;

export const POKEDEX_DETAILS_BUCKET_COUNT = 32;

export const POKEDEX_DETAILS_BUCKET_FILES = Array.from(
  { length: POKEDEX_DETAILS_BUCKET_COUNT },
  (_, index) => `pokedex-details/bucket-${String(index).padStart(2, '0')}.json`,
);

export const EN_POKEDEX_DETAILS_BUCKET_FILES = Array.from(
  { length: POKEDEX_DETAILS_BUCKET_COUNT },
  (_, index) =>
    `en/pokedex-details/bucket-${String(index).padStart(2, '0')}.json`,
);

export const REQUIRED_SPLIT_DATA_FILES = [
  'pokedex-core.json',
  'pokedex-details.json',
  'moves-core.json',
  'moves-details.json',
  'abilities-core.json',
  'abilities-details.json',
  'items-core.json',
  'typeChart.json',
  ...POKEDEX_DETAILS_BUCKET_FILES,
];

export const REQUIRED_EN_SPLIT_DATA_FILES = [
  'en/pokedex-core.json',
  'en/pokedex-details.json',
  'en/moves-core.json',
  'en/moves-details.json',
  'en/abilities-core.json',
  'en/abilities-details.json',
  'en/items-core.json',
  ...EN_POKEDEX_DETAILS_BUCKET_FILES,
];

export const STARTUP_DATA_FILES = [
  'pokedex-core.json',
  'moves-core.json',
  'abilities-core.json',
  'items-core.json',
  'typeChart.json',
];

export const STARTUP_EN_DATA_FILES = [
  'en/pokedex-core.json',
  'en/moves-core.json',
  'en/abilities-core.json',
  'en/items-core.json',
];

export const FORBIDDEN_RAW_DATA_FILES = [
  'pokedex.json',
  'moves.json',
  'abilities.json',
  'items.json',
];

export const FORBIDDEN_RAW_EN_DATA_FILES = [
  'en/pokedex.json',
  'en/moves.json',
  'en/abilities.json',
  'en/items.json',
];

export const FORBIDDEN_EAGER_PATTERNS = [
  /vendor-firebase/i,
  /roomService/i,
  /roomClientService/i,
  /roomMasterService/i,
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
  /\branks-/i,
  /\babilities-/i,
  /\bitems-/i,
  /\bleveling-/i,
  /\bstatuses-/i,
  /\btransformations-/i,
];

export const FORBIDDEN_EAGER_CONTENT_PATTERNS = [
  /data:image\/webp;base64,/i,
  /exportLiveRoomSnapshotJson/,
  /pokerole-live-room-snapshot/,
  // Non-shared src/engine/ module sentinels (ranks, abilities, items, leveling, statuses, transformations)
  /ritmo-doricalco/,
  /scudoprisma/,
  /vitamin_same_type_stack/,
  /Elettrorizzatore/,
  /Stato non presente\./,
  /terascoppio/,
  // Lazy i18n feature namespace sentinels (must never leak into eager chunks)
  /masterArena\.hud\.stageTitle/,
  /playerArena\.shell\.moveWillSpentNote/,
  /skillCheck\.preset\.pokemon\.explore/,
  /shopBag\.header\.defaultTitle/,
  /contest\.setup\.added/,
  /map\.sidebar\.movementValue/,
  /team\.editor\.rankUpTitle/,
  /master\.players\.trade\.moneySuccessLog/,
];

export const FORBIDDEN_ENTRY_CONTENT_PATTERNS = [
  /createDefaultRoomMapState/,
  /normalizeRoomMapState/,
  /map_borgo_estivo/,
  /compressMapImageFile/,
  /compressAvatarImageFile/,
  /Spazio immagini stanza insufficiente/,
];

export const FORBIDDEN_ENGINE_SHARED_CONTENT_PATTERNS = [
  /ritmo-doricalco/,
  /scudoprisma/,
  /terascoppio/,
];

export const FORBIDDEN_ABILITIES_CHUNK_PATTERN = /^abilities-/i;

export const FORBIDDEN_COMBAT_ENGINE_CHUNKS = [
  /^abilities-/i,
  /^weather-/i,
  /^transformations-/i,
  /^ranks-/i,
  /^statuses-/i,
  /^engine-combat-/i,
];

export const FORBIDDEN_LIGHTWEIGHT_LAZY_CHUNKS = [
  /engine-combat/i,
  /multiBattle/i,
  /engine-out-of-combat/i,
  /outOfCombat/i,
  /room-players/i,
  /players/i,
  /vendor-firebase/i,
];

export const LAZY_CLOSURE_RULES = [
  {
    chunkPrefix: 'ArenaTab',
    maxExtraGzipBytes: 75 * 1024,
    forbiddenChunks: FORBIDDEN_LIGHTWEIGHT_LAZY_CHUNKS,
  },
  {
    chunkPrefix: 'PokedexDialog',
    maxExtraGzipBytes: 75 * 1024,
    forbiddenChunks: [
      ...FORBIDDEN_LIGHTWEIGHT_LAZY_CHUNKS,
      /^abilities-/i,
      /^weather-/i,
      /^transformations-/i,
      /^ranks-/i,
      /^statuses-/i,
    ],
  },
  {
    chunkPrefix: 'LiveRoomDialog',
    maxExtraGzipBytes: 15 * 1024,
    forbiddenChunks: FORBIDDEN_LIGHTWEIGHT_LAZY_CHUNKS,
  },
  {
    chunkPrefix: 'HelpReferenceDialog',
    maxExtraGzipBytes: 15 * 1024,
    forbiddenChunks: FORBIDDEN_LIGHTWEIGHT_LAZY_CHUNKS,
  },
  {
    chunkPrefix: 'MapTab',
    maxExtraGzipBytes: 60 * 1024,
    forbiddenChunks: [
      /MasterPlayerInspectorDialog/i,
      /MapEditorModal/i,
      /HotspotEditorModal/i,
      /vendor-firebase/i,
      FORBIDDEN_ABILITIES_CHUNK_PATTERN,
    ],
  },
  {
    chunkPrefix: 'MasterTab',
    maxExtraGzipBytes: 220 * 1024,
    forbiddenChunks: [
      /MasterPlayerInspectorDialog/i,
      /SceneClockPanel/i,
      /SceneExtendedPanel/i,
      /SceneJournalPanel/i,
      /WildManualPanel/i,
      /WildHabitatPanel/i,
      /WildSavedPanel/i,
      /NpcRosterPanel/i,
      /NpcEditorPanel/i,
      /ToolkitRequestsPanel/i,
      /ToolkitGeneratorsPanel/i,
      /ToolkitBackupPanel/i,
      /PlayersRosterPanel/i,
      /PlayersGiftPanel/i,
      /PlayersRewardsPanel/i,
      /LiveTradeSection/i,
      /vendor-firebase/i,
      FORBIDDEN_ABILITIES_CHUNK_PATTERN,
    ],
  },
  {
    chunkPrefix: 'TeamTab',
    maxExtraGzipBytes: 230 * 1024,
    forbiddenChunks: [
      /AddPokemonModal/i,
      /ManageMovesModal/i,
      /EvolutionModal/i,
      /PcBoxSubTab/i,
      /EggsDaycareSubTab/i,
      /LiveCompanionsSubTab/i,
      /vendor-firebase/i,
      FORBIDDEN_ABILITIES_CHUNK_PATTERN,
    ],
  },
  {
    chunkPrefix: 'MasterArenaShell',
    maxExtraGzipBytes: 295 * 1024,
    forbiddenChunks: [
      /MasterSwitchTab/i,
      /MasterActionsTab/i,
      /MasterControlsTab/i,
      /vendor-firebase/i,
    ],
  },
  {
    chunkPrefix: 'liveRoomRuntime',
    maxExtraGzipBytes: 35 * 1024,
    excludeFromBudgetPatterns: [/vendor-firebase/i],
    forbiddenChunks: [
      /roomMasterService/i,
      /roomService/i,
      /engine-combat/i,
      /engine-out-of-combat/i,
      /encounters/i,
      /combat/i,
      /contests/i,
      /room-players/i,
      /multiBattle/i,
      /outOfCombat/i,
    ],
  },
  {
    chunkPrefix: 'TrainerDialog',
    forbiddenChunks: FORBIDDEN_COMBAT_ENGINE_CHUNKS,
  },
  {
    chunkPrefix: 'ShopBagDialog',
    forbiddenChunks: [FORBIDDEN_ABILITIES_CHUNK_PATTERN],
  },
  {
    chunkPrefix: 'MasterItemRestDialog',
    forbiddenChunks: [FORBIDDEN_ABILITIES_CHUNK_PATTERN],
  },
  {
    chunkPrefix: 'MasterPlayerInspectorDialog',
    forbiddenChunks: [FORBIDDEN_ABILITIES_CHUNK_PATTERN],
  },
];

const STATIC_JS_IMPORT_RE =
  /(?:^|[;\n}])\s*(?:import|export)\s*(?:(?:\*\s*(?:as\s+[\w$]+\s*)?|\{[^}]*\}|[\w$]+(?:\s*,\s*(?:\{[^}]*\}|\*\s*as\s+[\w$]+))?)\s*from\s*)?["'](\.\/[^"']+\.js)["']/g;

export function extractStaticJsImports(code) {
  const deps = new Set();
  for (const match of code.matchAll(STATIC_JS_IMPORT_RE)) {
    deps.add(path.basename(match[1]));
  }
  return [...deps];
}

export function computeStaticImportClosure(entryFile, importGraph) {
  const visited = new Set();
  const stack = [entryFile];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || visited.has(current)) continue;
    visited.add(current);
    const deps = importGraph.get(current) ?? [];
    for (const dep of deps) {
      if (!visited.has(dep)) {
        stack.push(dep);
      }
    }
  }
  return visited;
}

export function checkLazyChunkClosures(
  distDir,
  eagerFileNames,
  rules = LAZY_CLOSURE_RULES,
) {
  const assetsDir = path.join(distDir, 'assets');
  if (!fs.existsSync(assetsDir)) {
    return { checked: false, errors: [], results: [] };
  }

  const jsFiles = fs
    .readdirSync(assetsDir)
    .filter((file) => file.endsWith('.js'));
  const nonEagerJsFiles = jsFiles.filter((file) => !eagerFileNames.has(file));

  // Synthetic test fixtures with only eager JS chunks skip lazy closure checks.
  if (nonEagerJsFiles.length === 0) {
    return { checked: false, errors: [], results: [] };
  }

  const importGraph = new Map();
  const gzipSizes = new Map();

  for (const file of jsFiles) {
    const buffer = fs.readFileSync(path.join(assetsDir, file));
    gzipSizes.set(file, zlib.gzipSync(buffer).length);
    importGraph.set(file, extractStaticJsImports(buffer.toString('utf8')));
  }

  const errors = [];
  const results = [];

  for (const rule of rules) {
    const chunkFile = jsFiles.find((file) =>
      file.startsWith(`${rule.chunkPrefix}-`),
    );
    if (!chunkFile) {
      errors.push(
        `Missing expected lazy chunk for prefix "${rule.chunkPrefix}-" in dist/assets/.`,
      );
      continue;
    }

    const closure = computeStaticImportClosure(chunkFile, importGraph);
    const extraDeps = [...closure].filter(
      (dep) => dep !== chunkFile && !eagerFileNames.has(dep),
    );
    const excludeFromBudgetPatterns = rule.excludeFromBudgetPatterns ?? [];
    const budgetedExtraDeps =
      excludeFromBudgetPatterns.length > 0
        ? extraDeps.filter(
            (dep) => !excludeFromBudgetPatterns.some((p) => p.test(dep)),
          )
        : extraDeps;
    const extraGzipBytes = budgetedExtraDeps.reduce(
      (sum, dep) => sum + (gzipSizes.get(dep) ?? 0),
      0,
    );

    const forbiddenHits = [];
    for (const dep of extraDeps) {
      for (const pattern of rule.forbiddenChunks ?? []) {
        if (pattern.test(dep)) {
          forbiddenHits.push({ dep, pattern: pattern.source });
        }
      }
    }

    if (forbiddenHits.length > 0) {
      errors.push(
        `${rule.chunkPrefix} (${chunkFile}) statically imports forbidden lazy chunk(s): ` +
          forbiddenHits
            .map((hit) => `${hit.dep} (matched /${hit.pattern}/i)`)
            .join(', '),
      );
    }

    if (
      typeof rule.maxExtraGzipBytes === 'number' &&
      extraGzipBytes > rule.maxExtraGzipBytes
    ) {
      errors.push(
        `${rule.chunkPrefix} (${chunkFile}) non-eager static closure gzip size ` +
          `${formatKb(extraGzipBytes)} exceeds budget ${formatKb(rule.maxExtraGzipBytes)} ` +
          `(deps: ${extraDeps.join(', ') || 'none'}).`,
      );
    }

    results.push({
      chunkPrefix: rule.chunkPrefix,
      chunkFile,
      extraDeps,
      extraGzipBytes,
      maxExtraGzipBytes: rule.maxExtraGzipBytes,
    });
  }

  return {
    checked: true,
    errors,
    results,
  };
}

export function checkEngineSharedChunk(
  distDir,
  eagerFileNames,
  {
    maxRawBytes = MAX_ENGINE_SHARED_RAW_BYTES,
    forceCheck = false,
    hasDefaultLazyRules = true,
  } = {},
) {
  const assetsDir = path.join(distDir, 'assets');
  if (!fs.existsSync(assetsDir)) {
    if (!forceCheck) {
      return { checked: false, errors: [], result: null };
    }
    return {
      checked: true,
      errors: [
        'Missing expected shared engine chunk "engine-shared-*.js" in dist/assets/.',
      ],
      result: null,
    };
  }

  const jsFiles = fs
    .readdirSync(assetsDir)
    .filter((file) => file.endsWith('.js'))
    .sort();
  const nonEagerJsFiles = jsFiles.filter((file) => !eagerFileNames.has(file));
  const engineSharedFile = jsFiles.find((file) =>
    file.startsWith('engine-shared-'),
  );

  if (!forceCheck) {
    // Synthetic test fixtures with only eager JS chunks skip lazy/shared chunk checks.
    if (nonEagerJsFiles.length === 0) {
      return { checked: false, errors: [], result: null };
    }
    // Preserve custom-rule synthetic fixtures that do not model engine-shared-*.js.
    if (!hasDefaultLazyRules && !engineSharedFile) {
      return { checked: false, errors: [], result: null };
    }
  }

  if (!engineSharedFile) {
    return {
      checked: true,
      errors: [
        'Missing expected shared engine chunk "engine-shared-*.js" in dist/assets/.',
      ],
      result: null,
    };
  }

  const buffer = fs.readFileSync(path.join(assetsDir, engineSharedFile));
  const rawBytes = buffer.length;
  const text = buffer.toString('utf8');
  const errors = [];

  if (rawBytes > maxRawBytes) {
    errors.push(
      `engine-shared (${engineSharedFile}) raw size ${formatKb(rawBytes)} exceeds budget ${formatKb(maxRawBytes)}.`,
    );
  }

  for (const pattern of FORBIDDEN_ENGINE_SHARED_CONTENT_PATTERNS) {
    if (pattern.test(text)) {
      errors.push(
        `engine-shared (${engineSharedFile}) contains forbidden combat sentinel (matched /${pattern.source}/).`,
      );
    }
  }

  return {
    checked: true,
    errors,
    result: {
      file: engineSharedFile,
      rawBytes,
      maxRawBytes,
    },
  };
}

const formatKb = (bytes) => `${(bytes / 1024).toFixed(2)} kB`;

function isNonEmptyJsonObject(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length > 0
  );
}

function isNonEmptyJsonCollection(value) {
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  return isNonEmptyJsonObject(value);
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
    maxAnyJsChunkGzipBytes = MAX_ANY_JS_CHUNK_GZIP_BYTES,
    maxStartupDataGzipBytes = MAX_STARTUP_DATA_GZIP_BYTES,
    maxEnStartupDataGzipBytes = MAX_EN_STARTUP_DATA_GZIP_BYTES,
    maxEngineSharedRawBytes = MAX_ENGINE_SHARED_RAW_BYTES,
    requireEnOverlay,
    requireEngineShared,
    lazyClosureRules = LAZY_CLOSURE_RULES,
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

  // Enforce maximum gzip size across all JS chunks in dist/assets/
  const assetsDir = path.join(distDir, 'assets');
  let largestAnyJsChunk = { file: '', gzipBytes: 0 };
  const oversizedJsChunks = [];
  if (fs.existsSync(assetsDir)) {
    const allJsFiles = fs
      .readdirSync(assetsDir)
      .filter((file) => file.endsWith('.js'))
      .sort();
    for (const file of allJsFiles) {
      const content = fs.readFileSync(path.join(assetsDir, file));
      const gzipBytes = zlib.gzipSync(content).length;
      if (gzipBytes > largestAnyJsChunk.gzipBytes) {
        largestAnyJsChunk = { file, gzipBytes };
      }
      if (gzipBytes > maxAnyJsChunkGzipBytes) {
        oversizedJsChunks.push({ file, gzipBytes });
      }
    }
  }

  if (oversizedJsChunks.length > 0) {
    errors.push(
      '[check-eager-bundle] JS chunk size budget exceeded in dist/assets/:\n' +
        oversizedJsChunks
          .map(
            (chunk) =>
              `  - ${chunk.file} (${formatKb(chunk.gzipBytes)}) exceeds budget ${formatKb(maxAnyJsChunkGzipBytes)}.`,
          )
          .join('\n'),
    );
  }

  // Validate split JSON outputs in dist/data/
  const distDataDir = path.join(distDir, 'data');
  const startupFileSet = new Set(STARTUP_DATA_FILES);
  const pokedexDetailsBucketFileSet = new Set(POKEDEX_DETAILS_BUCKET_FILES);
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

    if (pokedexDetailsBucketFileSet.has(filename)) {
      if (!isNonEmptyJsonObject(parsed)) {
        splitDataErrors.push(
          `Split JSON file data/${filename} must contain a non-empty object.`,
        );
        continue;
      }
    } else if (!isNonEmptyJsonCollection(parsed)) {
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

  // Validate split English overlay JSON outputs in dist/data/en/
  const distEnDataDir = path.join(distDataDir, 'en');
  const shouldCheckEnSplit =
    requireEnOverlay === true ||
    fs.existsSync(distEnDataDir) ||
    path.resolve(distDir) === path.resolve(defaultDistDir);
  let enStartupDataGzipBytes = 0;

  if (shouldCheckEnSplit) {
    const enStartupFileSet = new Set(STARTUP_EN_DATA_FILES);
    const enBucketFileSet = new Set(EN_POKEDEX_DETAILS_BUCKET_FILES);
    const enSplitDataErrors = [];

    for (const filename of REQUIRED_EN_SPLIT_DATA_FILES) {
      const filePath = path.join(distDataDir, filename);
      if (!fs.existsSync(filePath)) {
        enSplitDataErrors.push(
          `Missing required split English JSON file: data/${filename}`,
        );
        continue;
      }

      const buffer = fs.readFileSync(filePath);
      let parsed;
      try {
        parsed = JSON.parse(buffer.toString('utf8'));
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        enSplitDataErrors.push(`Invalid JSON in data/${filename}: ${message}`);
        continue;
      }

      if (enBucketFileSet.has(filename)) {
        if (!isNonEmptyJsonObject(parsed)) {
          enSplitDataErrors.push(
            `Split English JSON file data/${filename} must contain a non-empty object.`,
          );
          continue;
        }
      } else if (!isNonEmptyJsonCollection(parsed)) {
        enSplitDataErrors.push(
          `Split English JSON file data/${filename} must contain a non-empty array or non-empty object.`,
        );
        continue;
      }

      if (enStartupFileSet.has(filename)) {
        enStartupDataGzipBytes += zlib.gzipSync(buffer).length;
      }
    }

    if (enSplitDataErrors.length > 0) {
      errors.push(
        '[check-eager-bundle] Split English JSON integrity check failed:\n' +
          enSplitDataErrors.map((err) => `  - ${err}`).join('\n'),
      );
    }

    if (enStartupDataGzipBytes > maxEnStartupDataGzipBytes) {
      errors.push(
        '[check-eager-bundle] English startup JSON gzip budget exceeded:\n' +
          `  - Total English core JSON gzip size ${formatKb(enStartupDataGzipBytes)} exceeds budget ${formatKb(maxEnStartupDataGzipBytes)}.`,
      );
    }

    const leftoverRawEnFiles = FORBIDDEN_RAW_EN_DATA_FILES.filter((filename) =>
      fs.existsSync(path.join(distDataDir, filename)),
    );
    if (leftoverRawEnFiles.length > 0) {
      errors.push(
        '[check-eager-bundle] Unexpected unsplit raw English JSON files in dist/data/en/:\n' +
          leftoverRawEnFiles.map((file) => `  - data/${file}`).join('\n'),
      );
    }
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

  // Trace static import closures of lazy chunks in dist/assets/
  const eagerFileNames = new Set(
    uniqueRefs.map((ref) => path.basename(ref.split(/[?#]/)[0])),
  );
  const engineSharedCheck =
    requireEngineShared === false
      ? { checked: false, errors: [], result: null }
      : checkEngineSharedChunk(distDir, eagerFileNames, {
          maxRawBytes: maxEngineSharedRawBytes,
          forceCheck:
            requireEngineShared === true ||
            path.resolve(distDir) === path.resolve(defaultDistDir),
          hasDefaultLazyRules: lazyClosureRules === LAZY_CLOSURE_RULES,
        });
  if (engineSharedCheck.errors.length > 0) {
    errors.push(
      '[check-eager-bundle] Shared engine chunk isolation check failed:\n' +
        engineSharedCheck.errors.map((err) => `  - ${err}`).join('\n'),
    );
  }

  const lazyCheck = checkLazyChunkClosures(
    distDir,
    eagerFileNames,
    lazyClosureRules,
  );
  if (lazyCheck.errors.length > 0) {
    errors.push(
      '[check-eager-bundle] Lazy chunk static closure check failed:\n' +
        lazyCheck.errors.map((err) => `  - ${err}`).join('\n'),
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
        largestAnyJsChunk,
        startupDataGzipBytes,
        enStartupDataGzipBytes,
        localStylesheetCount: localStylesheetHrefs.length,
        totalCssGzipBytes,
        engineShared: engineSharedCheck.result,
        lazyClosures: lazyCheck.results,
      },
    };
  }

  const engineSharedSummary = engineSharedCheck.result
    ? `, engine-shared: ${engineSharedCheck.result.file} ${formatKb(engineSharedCheck.result.rawBytes)} <= ${formatKb(engineSharedCheck.result.maxRawBytes)}`
    : '';

  const lazySummary = lazyCheck.checked
    ? `, ${lazyCheck.results.length} lazy chunk closure(s) verified (` +
      lazyCheck.results
        .map((r) => `${r.chunkPrefix} extra ${formatKb(r.extraGzipBytes)}`)
        .join(', ') +
      ')'
    : '';

  const largestAnySummary = largestAnyJsChunk.file
    ? `, largest JS chunk: ${largestAnyJsChunk.file} ${formatKb(largestAnyJsChunk.gzipBytes)} <= ${formatKb(maxAnyJsChunkGzipBytes)}`
    : '';

  const enSplitSummary = shouldCheckEnSplit
    ? `, ${REQUIRED_EN_SPLIT_DATA_FILES.length} split EN JSON files ` +
      `(EN core gzip: ${formatKb(enStartupDataGzipBytes)} <= ${formatKb(maxEnStartupDataGzipBytes)}, ` +
      `zero raw EN JSON files)`
    : '';

  const summary =
    `[check-eager-bundle] OK: ${uniqueRefs.length} eager JS tags ` +
    `(total gzip: ${formatKb(totalGzipBytes)} <= ${formatKb(maxEagerTotalGzipBytes)}, ` +
    `largest: ${largestChunk.ref} ${formatKb(largestChunk.gzipBytes)} <= ${formatKb(maxEagerChunkGzipBytes)}, ` +
    `zero forbidden chunks)${largestAnySummary}, ` +
    `${REQUIRED_SPLIT_DATA_FILES.length} split JSON files ` +
    `(startup gzip: ${formatKb(startupDataGzipBytes)} <= ${formatKb(maxStartupDataGzipBytes)}, ` +
    `zero raw source JSON files)${enSplitSummary}, ` +
    `${localStylesheetHrefs.length} local CSS stylesheet(s) ` +
    `(gzip: ${formatKb(totalCssGzipBytes)})${engineSharedSummary}${lazySummary}.`;

  return {
    ok: true,
    errors: [],
    summary,
    metrics: {
      eagerJsCount: uniqueRefs.length,
      eagerTotalGzipBytes: totalGzipBytes,
      largestChunk,
      largestAnyJsChunk,
      startupDataGzipBytes,
      enStartupDataGzipBytes,
      localStylesheetCount: localStylesheetHrefs.length,
      totalCssGzipBytes,
      engineShared: engineSharedCheck.result,
      lazyClosures: lazyCheck.results,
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
