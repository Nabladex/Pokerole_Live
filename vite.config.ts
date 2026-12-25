import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const PASSTHROUGH_DATA_FILES = [
  'moves.json',
  'abilities.json',
  'items.json',
  'typeChart.json',
] as const;

interface RawSpeciesRecord {
  id: string;
  descriptionIt?: string;
  learnset?: unknown[];
  [key: string]: unknown;
}

function buildSplitDataPayloads(publicDataDir: string): Record<string, string> {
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

  for (const species of speciesList) {
    const { descriptionIt = '', learnset = [], ...coreSpecies } = species;
    coreList.push(coreSpecies);
    detailsMap[species.id] = {
      descriptionIt,
      learnset,
    };
  }

  payloads['pokedex-core.json'] = JSON.stringify(coreList);
  payloads['pokedex-details.json'] = JSON.stringify(detailsMap);

  return payloads;
}

function getSourceDataMtimeSignature(publicDataDir: string): string {
  const files = [...PASSTHROUGH_DATA_FILES, 'pokedex.json'];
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
        const match = pathname.match(/\/data\/([^/]+\.json)$/);
        if (!match) {
          next();
          return;
        }
        const filename = match[1];
        const payloads = getPayloads();
        const body = payloads[filename];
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
        fs.writeFileSync(path.join(distDataDir, filename), content, 'utf8');
      }
      const unsplitDistPokedex = path.join(distDataDir, 'pokedex.json');
      if (fs.existsSync(unsplitDistPokedex)) {
        fs.unlinkSync(unsplitDistPokedex);
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), pokeroleDataSplitPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('firebase')) return 'vendor-firebase';
          if (id.includes('lucide-react')) return 'vendor-icons';
          if (
            id.includes('react-dom') ||
            id.includes('/react/') ||
            id.includes('zustand')
          ) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
});
