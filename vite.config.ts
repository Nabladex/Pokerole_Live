import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const PASSTHROUGH_DATA_FILES = ['typeChart.json'] as const;

const SPLIT_SOURCE_DATA_FILES = [
  'pokedex.json',
  'moves.json',
  'abilities.json',
  'items.json',
] as const;

export const POKEDEX_DETAILS_BUCKET_COUNT = 32;

export function getPokedexDetailsBucketIndex(dexNumber: number): number {
  const normalized = Number.isFinite(dexNumber) ? Math.trunc(dexNumber) : 1;
  return Math.max(
    0,
    Math.min(
      POKEDEX_DETAILS_BUCKET_COUNT - 1,
      Math.floor((Math.max(1, normalized) - 1) / 32),
    ),
  );
}

export function getPokedexDetailsBucketFilename(bucketIndex: number): string {
  return `pokedex-details/bucket-${String(bucketIndex).padStart(2, '0')}.json`;
}

interface RawSpeciesRecord {
  id: string;
  dexNumber?: number;
  descriptionIt?: string;
  learnset?: unknown[];
  [key: string]: unknown;
}

interface RawMoveRecord {
  id: string;
  flavorIt?: string;
  [key: string]: unknown;
}

interface RawAbilityRecord {
  id: string;
  descriptionIt?: string;
  [key: string]: unknown;
}

interface RawItemRecord {
  id: string;
  descriptionIt?: string;
  [key: string]: unknown;
}

export function buildSplitDataPayloads(
  publicDataDir: string,
): Record<string, string> {
  const payloads: Record<string, string> = {};

  for (const filename of PASSTHROUGH_DATA_FILES) {
    const raw = fs.readFileSync(path.join(publicDataDir, filename), 'utf8');
    payloads[filename] = JSON.stringify(JSON.parse(raw));
  }

  const rawPokedex = fs.readFileSync(
    path.join(publicDataDir, 'pokedex.json'),
    'utf8',
  );
  const speciesList = JSON.parse(rawPokedex) as RawSpeciesRecord[];
  const coreList: Array<Omit<RawSpeciesRecord, 'descriptionIt' | 'learnset'>> =
    [];
  const detailsMap: Record<
    string,
    { descriptionIt: string; learnset: unknown[] }
  > = {};
  const detailsBuckets: Array<
    Record<string, { descriptionIt: string; learnset: unknown[] }>
  > = Array.from({ length: POKEDEX_DETAILS_BUCKET_COUNT }, () => ({}));

  for (const species of speciesList) {
    const { descriptionIt = '', learnset = [], ...coreSpecies } = species;
    coreList.push(coreSpecies);
    const details = {
      descriptionIt,
      learnset,
    };
    detailsMap[species.id] = details;
    const bucketIndex = getPokedexDetailsBucketIndex(Number(species.dexNumber));
    detailsBuckets[bucketIndex][species.id] = details;
  }

  payloads['pokedex-core.json'] = JSON.stringify(coreList);
  payloads['pokedex-details.json'] = JSON.stringify(detailsMap);
  for (let i = 0; i < POKEDEX_DETAILS_BUCKET_COUNT; i += 1) {
    payloads[getPokedexDetailsBucketFilename(i)] = JSON.stringify(
      detailsBuckets[i],
    );
  }

  const rawMoves = fs.readFileSync(
    path.join(publicDataDir, 'moves.json'),
    'utf8',
  );
  const movesList = JSON.parse(rawMoves) as RawMoveRecord[];
  const movesCoreList: Array<Omit<RawMoveRecord, 'flavorIt'>> = [];
  const movesDetailsMap: Record<string, string> = {};

  for (const move of movesList) {
    const { flavorIt, ...coreMove } = move;
    movesCoreList.push(coreMove);
    if (flavorIt !== undefined) {
      movesDetailsMap[move.id] = flavorIt;
    }
  }

  payloads['moves-core.json'] = JSON.stringify(movesCoreList);
  payloads['moves-details.json'] = JSON.stringify(movesDetailsMap);

  const rawAbilities = fs.readFileSync(
    path.join(publicDataDir, 'abilities.json'),
    'utf8',
  );
  const abilitiesList = JSON.parse(rawAbilities) as RawAbilityRecord[];
  const abilitiesCoreList: Array<Omit<RawAbilityRecord, 'descriptionIt'>> = [];
  const abilitiesDetailsMap: Record<string, string> = {};

  for (const ability of abilitiesList) {
    const { descriptionIt = '', ...coreAbility } = ability;
    abilitiesCoreList.push(coreAbility);
    abilitiesDetailsMap[ability.id] = descriptionIt;
  }

  payloads['abilities-core.json'] = JSON.stringify(abilitiesCoreList);
  payloads['abilities-details.json'] = JSON.stringify(abilitiesDetailsMap);

  const rawItems = fs.readFileSync(
    path.join(publicDataDir, 'items.json'),
    'utf8',
  );
  const itemsList = JSON.parse(rawItems) as RawItemRecord[];
  const itemsCoreList: Array<Omit<RawItemRecord, 'descriptionIt'>> = [];

  for (const item of itemsList) {
    const { descriptionIt: _descriptionIt, ...coreItem } = item;
    itemsCoreList.push(coreItem);
  }

  payloads['items-core.json'] = JSON.stringify(itemsCoreList);

  return payloads;
}

function getSourceDataMtimeSignature(publicDataDir: string): string {
  const files = [...PASSTHROUGH_DATA_FILES, ...SPLIT_SOURCE_DATA_FILES];
  return files
    .map((file) => {
      const stat = fs.statSync(path.join(publicDataDir, file));
      return `${file}:${stat.mtimeMs}:${stat.size}`;
    })
    .join('|');
}

function pokeroleDataSplitPlugin(): Plugin {
  let rootDir = process.cwd();
  let outDir = 'dist';
  let cachedSignature = '';
  let cachedPayloads: Record<string, string> | null = null;

  const getPayloads = (): Record<string, string> => {
    const publicDataDir = path.join(rootDir, 'public', 'data');
    const signature = getSourceDataMtimeSignature(publicDataDir);
    if (!cachedPayloads || cachedSignature !== signature) {
      cachedPayloads = buildSplitDataPayloads(publicDataDir);
      cachedSignature = signature;
    }
    return cachedPayloads;
  };

  return {
    name: 'pokerole-data-split',
    configResolved(config) {
      rootDir = config.root;
      outDir = config.build.outDir;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url || (req.method !== 'GET' && req.method !== 'HEAD')) {
          next();
          return;
        }
        const pathname = req.url.split('?')[0];
        const match = pathname.match(/\/data\/((?:[^/]+\/)*[^/]+\.json)$/);
        if (!match) {
          next();
          return;
        }
        const filename = match[1];
        const payloads = getPayloads();
        const body = Object.prototype.hasOwnProperty.call(payloads, filename)
          ? payloads[filename]
          : undefined;
        if (body === undefined) {
          next();
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        res.end(body);
      });
    },
    closeBundle() {
      const publicDataDir = path.join(rootDir, 'public', 'data');
      if (!fs.existsSync(publicDataDir)) return;
      const distDataDir = path.resolve(rootDir, outDir, 'data');
      fs.mkdirSync(distDataDir, { recursive: true });
      const payloads = buildSplitDataPayloads(publicDataDir);
      for (const [filename, content] of Object.entries(payloads)) {
        const targetPath = path.join(distDataDir, filename);
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        fs.writeFileSync(targetPath, content, 'utf8');
      }
      for (const unsplitFile of SPLIT_SOURCE_DATA_FILES) {
        const unsplitDistPath = path.join(distDataDir, unsplitFile);
        if (fs.existsSync(unsplitDistPath)) {
          fs.unlinkSync(unsplitDistPath);
        }
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), pokeroleDataSplitPlugin()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            {
              name: 'vendor-firebase-firestore',
              priority: 35,
              test: /[\\/]node_modules[\\/](?:@firebase[\\/](?:firestore|webchannel-wrapper)|firebase[\\/]firestore)[\\/]/,
            },
            {
              name: 'vendor-firebase-auth',
              priority: 35,
              test: /[\\/]node_modules[\\/](?:@firebase[\\/]auth|firebase[\\/]auth)[\\/]/,
            },
            {
              name: 'vendor-firebase-core',
              priority: 30,
              test: /[\\/]node_modules[\\/](?:.*firebase|re2js[\\/])/,
            },
            {
              name: 'vendor-icons',
              priority: 30,
              test: /[\\/]node_modules[\\/].*lucide-react/,
            },
            {
              name: 'vendor-react',
              priority: 30,
              test: /[\\/]node_modules[\\/](?:react-dom|react|zustand)[\\/]/,
            },
            {
              name: 'engine-shared',
              priority: 20,
              test: /[\\/]src[\\/]engine[\\/](?:rankConfigs|trainerNormalize|sceneClock|turnTrackerDefaults)\.ts$/,
            },
            {
              name: 'room-shared',
              priority: 20,
              test: /[\\/]src[\\/]services[\\/]roomHelpers[\\/]shared\.ts$/,
            },
            {
              name: 'engine-combat',
              priority: 10,
              test: /[\\/]src[\\/]engine[\\/](?:combat|multiBattle|combatEffects|arenaActionRules)\.ts$/,
            },
            {
              name: 'engine-out-of-combat',
              priority: 10,
              test: /[\\/]src[\\/]engine[\\/]outOfCombat\.ts$/,
            },
            {
              name: 'room-players',
              priority: 10,
              test: /[\\/]src[\\/]services[\\/]roomHelpers[\\/]players\.ts$/,
            },
            {
              name: 'room-combat',
              priority: 10,
              test: /[\\/]src[\\/]services[\\/]roomHelpers[\\/](?:combat|combatAbilities|combatReactions|combatValidation)\.ts$/,
            },
          ],
        },
      },
    },
  },
});
