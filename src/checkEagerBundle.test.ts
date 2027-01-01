import { afterEach, describe, expect, it } from 'vitest';

const fsSpecifier: string = 'node:fs';
const osSpecifier: string = 'node:os';
const pathSpecifier: string = 'node:path';
const cryptoSpecifier: string = 'node:crypto';
const checkerSpecifier: string = '../scripts/check-eager-bundle.mjs';
const viteConfigSpecifier: string = '../vite.config.ts';

const fs = (await import(/* @vite-ignore */ fsSpecifier)) as {
  mkdirSync: (p: string, opts?: { recursive?: boolean }) => void;
  mkdtempSync: (prefix: string) => string;
  rmSync: (p: string, opts?: { recursive?: boolean; force?: boolean }) => void;
  unlinkSync: (p: string) => void;
  writeFileSync: (p: string, data: string | Uint8Array, encoding?: 'utf8') => void;
};

const os = (await import(/* @vite-ignore */ osSpecifier)) as {
  tmpdir: () => string;
};

const path = (await import(/* @vite-ignore */ pathSpecifier)) as {
  join: (...paths: string[]) => string;
};

const crypto = (await import(/* @vite-ignore */ cryptoSpecifier)) as {
  randomBytes: (size: number) => Uint8Array;
};

interface CheckBuildResult {
  ok: boolean;
  errors: string[];
  summary: string;
  metrics?: {
    eagerJsCount: number;
    eagerTotalGzipBytes: number;
    largestChunk: { ref: string; gzipBytes: number };
    largestAnyJsChunk?: { file: string; gzipBytes: number };
    startupDataGzipBytes: number;
    localStylesheetCount: number;
    totalCssGzipBytes: number;
    engineShared?: {
      file: string;
      rawBytes: number;
      maxRawBytes: number;
    } | null;
  };
}

const checker = (await import(/* @vite-ignore */ checkerSpecifier)) as {
  MAX_ANY_JS_CHUNK_GZIP_BYTES: number;
  MAX_STARTUP_DATA_GZIP_BYTES: number;
  MAX_ENGINE_SHARED_RAW_BYTES: number;
  POKEDEX_DETAILS_BUCKET_COUNT: number;
  POKEDEX_DETAILS_BUCKET_FILES: string[];
  REQUIRED_SPLIT_DATA_FILES: string[];
  STARTUP_DATA_FILES: string[];
  FORBIDDEN_RAW_DATA_FILES: string[];
  FORBIDDEN_ENGINE_SHARED_CONTENT_PATTERNS: RegExp[];
  FORBIDDEN_COMBAT_ENGINE_CHUNKS: RegExp[];
  FORBIDDEN_LIGHTWEIGHT_LAZY_CHUNKS: RegExp[];
  LAZY_CLOSURE_RULES: Array<{
    chunkPrefix: string;
    maxExtraGzipBytes?: number;
    excludeFromBudgetPatterns?: RegExp[];
    forbiddenChunks?: RegExp[];
  }>;
  extractStylesheetHrefs: (html: string) => string[];
  checkBuildIntegrity: (
    distDir?: string,
    options?: {
      maxEagerTotalGzipBytes?: number;
      maxEagerChunkGzipBytes?: number;
      maxAnyJsChunkGzipBytes?: number;
      maxStartupDataGzipBytes?: number;
      maxEngineSharedRawBytes?: number;
      requireEngineShared?: boolean;
      lazyClosureRules?: Array<{
        chunkPrefix: string;
        maxExtraGzipBytes?: number;
        excludeFromBudgetPatterns?: RegExp[];
        forbiddenChunks?: RegExp[];
      }>;
    },
  ) => CheckBuildResult;
};

const tempDirs: string[] = [];

function createValidDistFixture(options?: {
  indexHtml?: string;
  cssContent?: string;
  jsContent?: string;
}): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pokerole-check-bundle-'));
  tempDirs.push(dir);

  const assetsDir = path.join(dir, 'assets');
  const dataDir = path.join(dir, 'data');
  const pokedexDetailsDir = path.join(dataDir, 'pokedex-details');
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.mkdirSync(pokedexDetailsDir, { recursive: true });

  const defaultHtml = `<!doctype html>
<html lang="it">
  <head>
    <link
      href="https://fonts.googleapis.com/css2?family=Exo+2:wght@600&display=swap"
      rel="stylesheet"
    />
    <script type="module" crossorigin src="./assets/index-test.js"></script>
    <link rel="stylesheet" crossorigin href="./assets/index-test.css">
  </head>
  <body><div id="root"></div></body>
</html>`;

  fs.writeFileSync(
    path.join(dir, 'index.html'),
    options?.indexHtml ?? defaultHtml,
    'utf8',
  );
  fs.writeFileSync(
    path.join(assetsDir, 'index-test.js'),
    options?.jsContent ?? 'console.log("ok");',
    'utf8',
  );
  fs.writeFileSync(
    path.join(assetsDir, 'index-test.css'),
    options?.cssContent ?? 'body { color: #111; }',
    'utf8',
  );

  const splitPayloads: Record<string, unknown> = {
    'pokedex-core.json': [{ id: 'pikachu', name: 'Pikachu' }],
    'pokedex-details.json': { pikachu: { descriptionIt: 'Topolino elettrico', learnset: [] } },
    'moves-core.json': [{ id: 'tackle', name: 'Azione' }],
    'moves-details.json': { tackle: 'Attacco fisico base.' },
    'abilities-core.json': [{ id: 'static', name: 'Statico' }],
    'abilities-details.json': { static: 'Può paralizzare.' },
    'items-core.json': [{ id: 'potion', name: 'Pozione' }],
    'typeChart.json': { Fire: { Grass: 2 } },
  };

  for (const [filename, payload] of Object.entries(splitPayloads)) {
    fs.writeFileSync(
      path.join(dataDir, filename),
      JSON.stringify(payload),
      'utf8',
    );
  }

  for (let i = 0; i < checker.POKEDEX_DETAILS_BUCKET_COUNT; i += 1) {
    const bucketFilename = `bucket-${String(i).padStart(2, '0')}.json`;
    fs.writeFileSync(
      path.join(pokedexDetailsDir, bucketFilename),
      JSON.stringify({
        [`species_${i}`]: { descriptionIt: `Voce ${i}`, learnset: [] },
      }),
      'utf8',
    );
  }

  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('scripts/check-eager-bundle.mjs build integrity checks', () => {
  it('passes for a valid dist fixture with all 40 split JSON files (including 32 Pokedex detail buckets), local CSS, and external Google Fonts link', () => {
    const distDir = createValidDistFixture();
    const result = checker.checkBuildIntegrity(distDir);

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.summary).toContain('40 split JSON files');
    expect(result.summary).toContain('1 local CSS stylesheet(s)');
    expect(result.metrics?.startupDataGzipBytes).toBeGreaterThan(0);
    expect(result.metrics?.startupDataGzipBytes).toBeLessThanOrEqual(
      checker.MAX_STARTUP_DATA_GZIP_BYTES,
    );
  });

  it('keeps POKEDEX_DETAILS_BUCKET_COUNT aligned with vite.config.ts and excludes buckets from STARTUP_DATA_FILES', async () => {
    const { POKEDEX_DETAILS_BUCKET_COUNT: configBucketCount } = (await import(
      /* @vite-ignore */ viteConfigSpecifier
    )) as {
      POKEDEX_DETAILS_BUCKET_COUNT: number;
    };

    expect(checker.POKEDEX_DETAILS_BUCKET_COUNT).toBe(configBucketCount);
    expect(checker.POKEDEX_DETAILS_BUCKET_FILES).toHaveLength(configBucketCount);
    expect(checker.POKEDEX_DETAILS_BUCKET_FILES[0]).toBe(
      'pokedex-details/bucket-00.json',
    );
    expect(
      checker.POKEDEX_DETAILS_BUCKET_FILES[configBucketCount - 1],
    ).toBe(`pokedex-details/bucket-${String(configBucketCount - 1).padStart(2, '0')}.json`);

    for (const bucketFile of checker.POKEDEX_DETAILS_BUCKET_FILES) {
      expect(checker.REQUIRED_SPLIT_DATA_FILES).toContain(bucketFile);
      expect(checker.STARTUP_DATA_FILES).not.toContain(bucketFile);
    }
  });

  it('fails when any Pokedex detail bucket file is missing', () => {
    const distDir = createValidDistFixture();
    fs.unlinkSync(
      path.join(distDir, 'data', 'pokedex-details', 'bucket-00.json'),
    );
    fs.unlinkSync(
      path.join(distDir, 'data', 'pokedex-details', 'bucket-31.json'),
    );

    const result = checker.checkBuildIntegrity(distDir);

    expect(result.ok).toBe(false);
    const combined = result.errors.join('\n');
    expect(combined).toContain(
      'Missing required split JSON file: data/pokedex-details/bucket-00.json',
    );
    expect(combined).toContain(
      'Missing required split JSON file: data/pokedex-details/bucket-31.json',
    );
  });

  it('fails when a Pokedex detail bucket file has invalid JSON syntax', () => {
    const distDir = createValidDistFixture();
    fs.writeFileSync(
      path.join(distDir, 'data', 'pokedex-details', 'bucket-07.json'),
      '{not-valid-bucket-json',
      'utf8',
    );

    const result = checker.checkBuildIntegrity(distDir);

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain(
      'Invalid JSON in data/pokedex-details/bucket-07.json',
    );
  });

  it('fails when a Pokedex detail bucket file is empty or not a JSON object', () => {
    const distDir = createValidDistFixture();
    fs.writeFileSync(
      path.join(distDir, 'data', 'pokedex-details', 'bucket-01.json'),
      '{}',
      'utf8',
    );
    fs.writeFileSync(
      path.join(distDir, 'data', 'pokedex-details', 'bucket-02.json'),
      '[{"id":"pikachu"}]',
      'utf8',
    );
    fs.writeFileSync(
      path.join(distDir, 'data', 'pokedex-details', 'bucket-03.json'),
      'null',
      'utf8',
    );

    const result = checker.checkBuildIntegrity(distDir);

    expect(result.ok).toBe(false);
    const combined = result.errors.join('\n');
    expect(combined).toContain(
      'Split JSON file data/pokedex-details/bucket-01.json must contain a non-empty object.',
    );
    expect(combined).toContain(
      'Split JSON file data/pokedex-details/bucket-02.json must contain a non-empty object.',
    );
    expect(combined).toContain(
      'Split JSON file data/pokedex-details/bucket-03.json must contain a non-empty object.',
    );
  });

  it('fails when any required split JSON file is missing', () => {
    const distDir = createValidDistFixture();
    fs.unlinkSync(path.join(distDir, 'data', 'moves-details.json'));
    fs.unlinkSync(path.join(distDir, 'data', 'typeChart.json'));

    const result = checker.checkBuildIntegrity(distDir);

    expect(result.ok).toBe(false);
    const combined = result.errors.join('\n');
    expect(combined).toContain('Missing required split JSON file: data/moves-details.json');
    expect(combined).toContain('Missing required split JSON file: data/typeChart.json');
  });

  it('fails when a split JSON file has invalid JSON syntax', () => {
    const distDir = createValidDistFixture();
    fs.writeFileSync(
      path.join(distDir, 'data', 'pokedex-core.json'),
      '{not-valid-json',
      'utf8',
    );

    const result = checker.checkBuildIntegrity(distDir);

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('Invalid JSON in data/pokedex-core.json');
  });

  it('fails when a split JSON file contains an empty array, empty object, or null', () => {
    const distDir = createValidDistFixture();
    fs.writeFileSync(path.join(distDir, 'data', 'pokedex-core.json'), '[]', 'utf8');
    fs.writeFileSync(path.join(distDir, 'data', 'pokedex-details.json'), '{}', 'utf8');
    fs.writeFileSync(path.join(distDir, 'data', 'typeChart.json'), 'null', 'utf8');

    const result = checker.checkBuildIntegrity(distDir);

    expect(result.ok).toBe(false);
    const combined = result.errors.join('\n');
    expect(combined).toContain(
      'Split JSON file data/pokedex-core.json must contain a non-empty array or non-empty object.',
    );
    expect(combined).toContain(
      'Split JSON file data/pokedex-details.json must contain a non-empty array or non-empty object.',
    );
    expect(combined).toContain(
      'Split JSON file data/typeChart.json must contain a non-empty array or non-empty object.',
    );
  });

  it('fails when startup JSON gzip size exceeds the 150 kB budget', () => {
    const distDir = createValidDistFixture();
    // High-entropy base64 string compresses to roughly its raw byte count (~170 kB > 150 kB).
    const rawBytes = crypto.randomBytes(170 * 1024);
    let binary = '';
    for (let i = 0; i < rawBytes.length; i += 1) {
      binary += String.fromCharCode(rawBytes[i] ?? 0);
    }
    const incompressible = btoa(binary);
    fs.writeFileSync(
      path.join(distDir, 'data', 'pokedex-core.json'),
      JSON.stringify([{ id: 'bloated', payload: incompressible }]),
      'utf8',
    );

    const result = checker.checkBuildIntegrity(distDir);

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('Startup JSON gzip budget exceeded');
    expect(result.metrics?.startupDataGzipBytes).toBeGreaterThan(
      checker.MAX_STARTUP_DATA_GZIP_BYTES,
    );
  });

  it('rejects leftover unsplit raw source JSON files in dist/data/', () => {
    const distDir = createValidDistFixture();
    fs.writeFileSync(path.join(distDir, 'data', 'pokedex.json'), '[{"id":"raw"}]', 'utf8');
    fs.writeFileSync(path.join(distDir, 'data', 'items.json'), '[{"id":"raw"}]', 'utf8');

    const result = checker.checkBuildIntegrity(distDir);

    expect(result.ok).toBe(false);
    const combined = result.errors.join('\n');
    expect(combined).toContain('Unexpected unsplit raw source JSON files in dist/data/');
    expect(combined).toContain('data/pokedex.json');
    expect(combined).toContain('data/items.json');
  });

  it('fails when a referenced local CSS stylesheet is missing or empty', () => {
    const missingCssDir = createValidDistFixture();
    fs.unlinkSync(path.join(missingCssDir, 'assets', 'index-test.css'));

    const missingResult = checker.checkBuildIntegrity(missingCssDir);
    expect(missingResult.ok).toBe(false);
    expect(missingResult.errors.join('\n')).toContain(
      'Missing local stylesheet asset: ./assets/index-test.css',
    );

    const emptyCssDir = createValidDistFixture({ cssContent: '' });
    const emptyResult = checker.checkBuildIntegrity(emptyCssDir);
    expect(emptyResult.ok).toBe(false);
    expect(emptyResult.errors.join('\n')).toContain(
      'Local stylesheet asset is empty (0 bytes): ./assets/index-test.css',
    );
  });

  it('ignores external stylesheet URLs (http://, https://, //) regardless of attribute order and requires at least one local stylesheet', () => {
    const externalOnlyHtml = `<!doctype html>
<html>
  <head>
    <link href="https://fonts.googleapis.com/css2?family=Exo+2" rel="stylesheet" />
    <link rel="stylesheet" href="http://cdn.example.com/legacy.css" />
    <link href="//cdn.example.com/protocol-relative.css" rel="stylesheet" />
    <script type="module" src="./assets/index-test.js"></script>
  </head>
</html>`;

    const distDir = createValidDistFixture({ indexHtml: externalOnlyHtml });
    const result = checker.checkBuildIntegrity(distDir);

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain(
      'No local stylesheet <link rel="stylesheet"> found in dist/index.html.',
    );

    const withLocalAfterExternalHtml = `<!doctype html>
<html>
  <head>
    <link href="https://fonts.googleapis.com/css2?family=Exo+2" rel="stylesheet" />
    <link rel="stylesheet" href="http://cdn.example.com/legacy.css" />
    <link href="//cdn.example.com/protocol-relative.css" rel="stylesheet" />
    <link href="./assets/index-test.css" crossorigin rel="stylesheet" />
    <script type="module" src="./assets/index-test.js"></script>
  </head>
</html>`;

    const validDir = createValidDistFixture({
      indexHtml: withLocalAfterExternalHtml,
    });
    const validResult = checker.checkBuildIntegrity(validDir);

    expect(validResult.ok).toBe(true);
    expect(validResult.metrics?.localStylesheetCount).toBe(1);
  });

  it('preserves existing forbidden eager JS chunk detection', () => {
    const forbiddenHtml = `<!doctype html>
<html>
  <head>
    <script type="module" src="./assets/vendor-firebase-abc.js"></script>
    <link rel="stylesheet" href="./assets/index-test.css" />
  </head>
</html>`;
    const distDir = createValidDistFixture({ indexHtml: forbiddenHtml });
    fs.writeFileSync(
      path.join(distDir, 'assets', 'vendor-firebase-abc.js'),
      'console.log("firebase");',
      'utf8',
    );

    const result = checker.checkBuildIntegrity(distDir);

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain(
      'Forbidden eager domain / Firebase chunk detected in dist/index.html',
    );
  });

  it('fails when an eager chunk contains non-shared engine content sentinels', () => {
    const engineSentinels = [
      ['ranks', 'const x = "ritmo-doricalco";'],
      ['abilities', 'const x = "scudoprisma";'],
      ['items', 'const x = "vitamin_same_type_stack";'],
      ['leveling', 'const x = "Elettrorizzatore";'],
      ['statuses', 'const x = "Stato non presente.";'],
      ['transformations', 'const x = "terascoppio";'],
    ] as const;

    for (const [moduleName, jsContent] of engineSentinels) {
      const distDir = createValidDistFixture({ jsContent });
      const result = checker.checkBuildIntegrity(distDir);

      expect(result.ok, `expected ${moduleName} sentinel to fail checkBuildIntegrity`).toBe(
        false,
      );
      expect(result.errors.join('\n')).toContain(
        'Forbidden content detected in eager JS assets',
      );
    }
  });

  it('fails when dist/index.html references a non-shared engine chunk name eagerly', () => {
    for (const chunkFile of [
      'ranks-abc123.js',
      'abilities-abc123.js',
      'items-abc123.js',
      'leveling-abc123.js',
      'statuses-abc123.js',
      'transformations-abc123.js',
    ]) {
      const html = `<!doctype html>
<html>
  <head>
    <script type="module" src="./assets/index-test.js"></script>
    <link rel="modulepreload" crossorigin href="./assets/${chunkFile}" />
    <link rel="stylesheet" href="./assets/index-test.css" />
  </head>
</html>`;
      const distDir = createValidDistFixture({ indexHtml: html });
      fs.writeFileSync(
        path.join(distDir, 'assets', chunkFile),
        'console.log("engine");',
        'utf8',
      );

      const result = checker.checkBuildIntegrity(distDir);

      expect(result.ok, `expected eager ${chunkFile} to fail checkBuildIntegrity`).toBe(
        false,
      );
      expect(result.errors.join('\n')).toContain(
        'Forbidden eager domain / Firebase chunk detected in dist/index.html',
      );
    }
  });

  it('fails when any JS chunk in dist/assets/ exceeds the 100 kB gzip budget', () => {
    const distDir = createValidDistFixture();
    // High-entropy base64 string compresses to roughly its raw byte count (~110 kB > 100 kB).
    const rawBytes = crypto.randomBytes(110 * 1024);
    let binary = '';
    for (let i = 0; i < rawBytes.length; i += 1) {
      binary += String.fromCharCode(rawBytes[i] ?? 0);
    }
    const incompressible = btoa(binary);
    fs.writeFileSync(
      path.join(distDir, 'assets', 'vendor-firebase-firestore-oversized.js'),
      `export const payload = "${incompressible}";`,
      'utf8',
    );

    const result = checker.checkBuildIntegrity(distDir, {
      lazyClosureRules: [],
    });

    expect(result.ok).toBe(false);
    const combined = result.errors.join('\n');
    expect(combined).toContain('JS chunk size budget exceeded in dist/assets/');
    expect(combined).toContain('vendor-firebase-firestore-oversized.js');
    expect(result.metrics?.largestAnyJsChunk?.file).toBe(
      'vendor-firebase-firestore-oversized.js',
    );
    expect(result.metrics?.largestAnyJsChunk?.gzipBytes).toBeGreaterThan(
      checker.MAX_ANY_JS_CHUNK_GZIP_BYTES,
    );
  });

  it('passes when all JS chunks in dist/assets/ are within the 100 kB gzip budget', () => {
    const distDir = createValidDistFixture();
    for (const chunkFile of [
      'vendor-firebase-firestore-ok.js',
      'vendor-firebase-auth-ok.js',
      'vendor-firebase-core-ok.js',
    ]) {
      fs.writeFileSync(
        path.join(distDir, 'assets', chunkFile),
        `export const chunk = "${chunkFile}";`,
        'utf8',
      );
    }

    const result = checker.checkBuildIntegrity(distDir, {
      lazyClosureRules: [],
    });

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.metrics?.largestAnyJsChunk?.gzipBytes).toBeLessThanOrEqual(
      checker.MAX_ANY_JS_CHUNK_GZIP_BYTES,
    );
    expect(result.summary).toContain('largest JS chunk:');
  });

  it('rejects split vendor-firebase-* chunks if leaked into dist/index.html or lightweight lazy closures', () => {
    for (const chunkFile of [
      'vendor-firebase-firestore-abc.js',
      'vendor-firebase-auth-abc.js',
      'vendor-firebase-core-abc.js',
    ]) {
      const eagerHtml = `<!doctype html>
<html>
  <head>
    <script type="module" src="./assets/index-test.js"></script>
    <link rel="modulepreload" crossorigin href="./assets/${chunkFile}" />
    <link rel="stylesheet" href="./assets/index-test.css" />
  </head>
</html>`;
      const eagerDir = createValidDistFixture({ indexHtml: eagerHtml });
      fs.writeFileSync(
        path.join(eagerDir, 'assets', chunkFile),
        'console.log("firebase");',
        'utf8',
      );

      const eagerResult = checker.checkBuildIntegrity(eagerDir, {
        lazyClosureRules: [],
      });
      expect(eagerResult.ok, `expected eager ${chunkFile} to fail`).toBe(false);
      expect(eagerResult.errors.join('\n')).toContain(
        'Forbidden eager domain / Firebase chunk detected in dist/index.html',
      );

      const lazyDir = createValidDistFixture();
      fs.writeFileSync(
        path.join(lazyDir, 'assets', chunkFile),
        'export const fb = 1;',
        'utf8',
      );
      fs.writeFileSync(
        path.join(lazyDir, 'assets', 'LiveRoomDialog-test.js'),
        `import { fb } from "./${chunkFile}"; console.log(fb);`,
        'utf8',
      );

      const lazyResult = checker.checkBuildIntegrity(lazyDir, {
        lazyClosureRules: [
          {
            chunkPrefix: 'LiveRoomDialog',
            maxExtraGzipBytes: 15 * 1024,
            forbiddenChunks: checker.FORBIDDEN_LIGHTWEIGHT_LAZY_CHUNKS,
          },
        ],
      });
      expect(lazyResult.ok, `expected lazy leak of ${chunkFile} to fail`).toBe(
        false,
      );
      expect(lazyResult.errors.join('\n')).toContain(
        'statically imports forbidden lazy chunk(s)',
      );
      expect(lazyResult.errors.join('\n')).toContain(chunkFile);
    }
  });

  it('rejects liveRoomRuntime statically importing roomMasterService or combat chunks while excluding vendor-firebase from its app-code budget', () => {
    const liveRule = checker.LAZY_CLOSURE_RULES.find(
      (rule) => rule.chunkPrefix === 'liveRoomRuntime',
    );
    expect(liveRule).toBeDefined();

    // Passing case: liveRoomRuntime imports roomClientService + vendor-firebase (excluded from app budget)
    const okDir = createValidDistFixture();
    const incompressibleFirebasePayload = Array.from(
      crypto.randomBytes(40 * 1024),
      (byte) => byte.toString(16).padStart(2, '0'),
    ).join('');
    fs.writeFileSync(
      path.join(okDir, 'assets', 'vendor-firebase-firestore-abc.js'),
      `export const fb = "${incompressibleFirebasePayload}";`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(okDir, 'assets', 'roomClientService-abc.js'),
      'import { fb } from "./vendor-firebase-firestore-abc.js"; export const client = fb;',
      'utf8',
    );
    fs.writeFileSync(
      path.join(okDir, 'assets', 'liveRoomRuntime-abc.js'),
      'import { client } from "./roomClientService-abc.js"; console.log(client);',
      'utf8',
    );

    const okResult = checker.checkBuildIntegrity(okDir, {
      lazyClosureRules: liveRule ? [liveRule] : [],
    });
    expect(okResult.ok).toBe(true);

    // Failing case: liveRoomRuntime statically imports roomMasterService
    const badDir = createValidDistFixture();
    fs.writeFileSync(
      path.join(badDir, 'assets', 'roomMasterService-abc.js'),
      'export const master = 1;',
      'utf8',
    );
    fs.writeFileSync(
      path.join(badDir, 'assets', 'liveRoomRuntime-abc.js'),
      'import { master } from "./roomMasterService-abc.js"; console.log(master);',
      'utf8',
    );

    const badResult = checker.checkBuildIntegrity(badDir, {
      lazyClosureRules: liveRule ? [liveRule] : [],
    });
    expect(badResult.ok).toBe(false);
    expect(badResult.errors.join('\n')).toContain('roomMasterService-abc.js');
  });

  it('enforces engine-shared-*.js presence, 25 kB raw size limit, and combat sentinel isolation', () => {
    // Missing engine-shared-*.js fails when required
    const missingDir = createValidDistFixture();
    const missingResult = checker.checkBuildIntegrity(missingDir, {
      lazyClosureRules: [],
      requireEngineShared: true,
    });
    expect(missingResult.ok).toBe(false);
    expect(missingResult.errors.join('\n')).toContain(
      'Missing expected shared engine chunk "engine-shared-*.js" in dist/assets/.',
    );

    // Lightweight, clean engine-shared-*.js passes
    const okDir = createValidDistFixture();
    fs.writeFileSync(
      path.join(okDir, 'assets', 'engine-shared-ok.js'),
      'export const calculateBaseStats = () => ({ maxHp: 10 });',
      'utf8',
    );
    const okResult = checker.checkBuildIntegrity(okDir, {
      lazyClosureRules: [],
      requireEngineShared: true,
    });
    expect(okResult.ok).toBe(true);
    expect(okResult.errors).toEqual([]);
    expect(okResult.metrics?.engineShared?.file).toBe('engine-shared-ok.js');
    expect(okResult.metrics?.engineShared?.rawBytes).toBeLessThanOrEqual(
      checker.MAX_ENGINE_SHARED_RAW_BYTES,
    );
    expect(okResult.summary).toContain('engine-shared: engine-shared-ok.js');

    // Oversized engine-shared-*.js (> 25 kB raw) fails even if highly compressible
    const oversizedDir = createValidDistFixture();
    fs.writeFileSync(
      path.join(oversizedDir, 'assets', 'engine-shared-big.js'),
      `export const pad = "${'a'.repeat(checker.MAX_ENGINE_SHARED_RAW_BYTES)}";`,
      'utf8',
    );
    const oversizedResult = checker.checkBuildIntegrity(oversizedDir, {
      lazyClosureRules: [],
    });
    expect(oversizedResult.ok).toBe(false);
    expect(oversizedResult.errors.join('\n')).toContain(
      'engine-shared (engine-shared-big.js) raw size',
    );
    expect(oversizedResult.errors.join('\n')).toContain('exceeds budget');

    // Combat sentinels inside engine-shared-*.js fail
    for (const sentinel of ['ritmo-doricalco', 'scudoprisma', 'terascoppio']) {
      const sentinelDir = createValidDistFixture();
      fs.writeFileSync(
        path.join(sentinelDir, 'assets', 'engine-shared-leaked.js'),
        `export const leaked = "${sentinel}";`,
        'utf8',
      );
      const sentinelResult = checker.checkBuildIntegrity(sentinelDir, {
        lazyClosureRules: [],
      });
      expect(
        sentinelResult.ok,
        `expected engine-shared sentinel "${sentinel}" to fail`,
      ).toBe(false);
      expect(sentinelResult.errors.join('\n')).toContain(
        'contains forbidden combat sentinel',
      );
      expect(sentinelResult.errors.join('\n')).toContain(sentinel);
    }
  });

  it('rejects any of the eight non-combat chunks statically importing abilities-*', () => {
    const nonCombatPrefixes = [
      'TrainerDialog',
      'ShopBagDialog',
      'MapTab',
      'MasterItemRestDialog',
      'MasterPlayerInspectorDialog',
      'PokedexDialog',
      'TeamTab',
      'MasterTab',
    ];

    for (const prefix of nonCombatPrefixes) {
      const rule = checker.LAZY_CLOSURE_RULES.find(
        (candidate) => candidate.chunkPrefix === prefix,
      );
      expect(rule, `expected LAZY_CLOSURE_RULES entry for ${prefix}`).toBeDefined();
      if (!rule) continue;

      // Passing case: detached from abilities-*
      const okDir = createValidDistFixture();
      fs.writeFileSync(
        path.join(okDir, 'assets', 'engine-shared-ok.js'),
        'export const shared = 1;',
        'utf8',
      );
      fs.writeFileSync(
        path.join(okDir, 'assets', `${prefix}-ok.js`),
        'import { shared } from "./engine-shared-ok.js"; console.log(shared);',
        'utf8',
      );
      const okResult = checker.checkBuildIntegrity(okDir, {
        lazyClosureRules: [rule],
      });
      expect(okResult.ok, `expected clean ${prefix} to pass`).toBe(true);

      // Failing case: transitive static import of abilities-*
      const badDir = createValidDistFixture();
      fs.writeFileSync(
        path.join(badDir, 'assets', 'abilities-test.js'),
        'export const ability = 1;',
        'utf8',
      );
      fs.writeFileSync(
        path.join(badDir, 'assets', 'helper-bridge.js'),
        'import { ability } from "./abilities-test.js"; export const helper = ability;',
        'utf8',
      );
      fs.writeFileSync(
        path.join(badDir, 'assets', `${prefix}-bad.js`),
        'import { helper } from "./helper-bridge.js"; console.log(helper);',
        'utf8',
      );
      const badResult = checker.checkBuildIntegrity(badDir, {
        lazyClosureRules: [rule],
      });
      expect(
        badResult.ok,
        `expected ${prefix} importing abilities-test.js to fail`,
      ).toBe(false);
      const combined = badResult.errors.join('\n');
      expect(combined).toContain(`${prefix} (${prefix}-bad.js)`);
      expect(combined).toContain('abilities-test.js');
    }
  });

  it('rejects TrainerDialog and PokedexDialog statically importing any combat engine chunk', () => {
    const combatChunks = [
      'abilities-test.js',
      'weather-test.js',
      'transformations-test.js',
      'ranks-test.js',
      'statuses-test.js',
      'engine-combat-test.js',
    ];

    for (const prefix of ['TrainerDialog', 'PokedexDialog']) {
      const rule = checker.LAZY_CLOSURE_RULES.find(
        (candidate) => candidate.chunkPrefix === prefix,
      );
      expect(rule, `expected LAZY_CLOSURE_RULES entry for ${prefix}`).toBeDefined();
      if (!rule) continue;

      for (const combatChunk of combatChunks) {
        const badDir = createValidDistFixture();
        fs.writeFileSync(
          path.join(badDir, 'assets', combatChunk),
          'export const combat = 1;',
          'utf8',
        );
        fs.writeFileSync(
          path.join(badDir, 'assets', `${prefix}-bad.js`),
          `import { combat } from "./${combatChunk}"; console.log(combat);`,
          'utf8',
        );

        const result = checker.checkBuildIntegrity(badDir, {
          lazyClosureRules: [rule],
        });
        expect(
          result.ok,
          `expected ${prefix} importing ${combatChunk} to fail`,
        ).toBe(false);
        const combined = result.errors.join('\n');
        expect(combined).toContain(`${prefix} (${prefix}-bad.js)`);
        expect(combined).toContain(combatChunk);
      }
    }
  });
});
