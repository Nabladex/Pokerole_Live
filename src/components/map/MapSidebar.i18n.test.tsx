import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useSyncExternalStore: <T,>(
      subscribe: (onStoreChange: () => void) => () => void,
      getSnapshot: () => T,
    ) => actual.useSyncExternalStore(subscribe, getSnapshot, getSnapshot),
  };
});

import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import type {
  MapHotspot,
  MapHotspotActionKind,
  MapToken,
  NpcTrainer,
  PokemonInstance,
  RoomMapScene,
} from '../../types';
import {
  HOTSPOT_KIND_META,
  getHotspotKindLabel,
  getHotspotKindMeta,
} from './hotspotMeta';
import { MapSidebar, type RoomTokenSourcePlayer } from './MapSidebar';
import mapSidebarSource from './MapSidebar.tsx?raw';
import {
  getLocalizedTokenStatusBadge,
  type ResolvedTokenView,
} from './tokenSheetResolver';

function makePokemon(
  instanceId: string,
  nickname: string,
  currentHp = 6,
): PokemonInstance {
  return {
    instanceId,
    speciesId: 'pikachu',
    nickname,
    rank: 'starter',
    nature: 'Allegra',
    abilityId: 'static',
    happiness: 2,
    loyalty: 2,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    socialAttributes: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    skills: {},
    knownMoveIds: [],
    currentHp,
    currentWill: 3,
    statuses: [],
    trainingPoints: 0,
  };
}

function makeToken(overrides: Partial<MapToken> = {}): MapToken {
  return {
    id: 'tok_1',
    kind: 'pokemon',
    name: 'Sparky',
    x: 20,
    y: 30,
    affiliation: 'ally',
    ownerPlayerId: 'player_1',
    ownerName: 'Ash',
    typePrimary: 'Electric',
    currentHp: 5,
    maxHp: 6,
    currentWill: 3,
    maxWill: 4,
    initiative: 7,
    movementCells: 6,
    statuses: ['PAR', 'BRU'],
    size: 1,
    auraRadiusCells: 2,
    auraColor: '#267D73',
    hiddenFromPlayers: false,
    ...overrides,
  };
}

function makeScene(overrides: Partial<RoomMapScene> = {}): RoomMapScene {
  return {
    id: 'map_1',
    name: 'Test Arena',
    mode: 'tactical',
    backgroundKind: 'preset',
    presetId: 'emerald-clearing',
    aspectRatio: 1.5,
    gridCols: 12,
    gridRows: 8,
    metersPerCell: 1.5,
    showGrid: true,
    snapToGrid: true,
    terrain: {},
    fogEnabled: false,
    fogCells: [],
    tokens: [],
    hotspots: [],
    updatedAt: 1000,
    ...overrides,
  };
}

function renderSidebar(overrides: Partial<Parameters<typeof MapSidebar>[0]> = {}) {
  const token = makeToken();
  const hotspots: MapHotspot[] = [
    {
      id: 'hs_shop',
      label: 'Poké Mart',
      kind: 'shop',
      x: 20,
      y: 30,
    },
    {
      id: 'hs_center',
      label: 'Town Center',
      kind: 'pokecenter',
      x: 50,
      y: 60,
    },
  ];
  const hiddenToken = makeToken({
    id: 'tok_hidden',
    name: 'Gengar',
    affiliation: 'enemy',
    hiddenFromPlayers: true,
    initiative: 9,
  });
  const scene = makeScene({
    tokens: [token, hiddenToken],
    hotspots,
  });
  const p1Mon = makePokemon('pk_1', 'Sparky', 5);
  const wildMon = makePokemon('wild_1', 'Zubat', 4);
  const npcMon = makePokemon('npc_pk_1', 'Persian', 6);
  const playersForLibrary: RoomTokenSourcePlayer[] = [
    { playerId: 'player_1', trainerName: 'Ash', team: [p1Mon] },
  ];
  const npcRoster: NpcTrainer[] = [
    {
      id: 'npc_1',
      name: 'Giovanni',
      title: 'Boss',
      rank: 'master',
      team: [npcMon],
    },
  ];
  const resolvedSelected: ResolvedTokenView = {
    token,
    isLinked: true,
    linkType: 'pokemon',
    linkLabel: 'Pokémon Sheet (Sparky)',
    name: 'Sparky',
    types: ['Electric'],
    ownerName: 'Ash',
    currentHp: 5,
    maxHp: 6,
    currentWill: 3,
    maxWill: 4,
    initiative: 7,
    movementCells: 6,
    statuses: ['PAR', 'BRU'],
    statsSummary: [],
    linkedPlayerId: 'player_1',
    linkedPokemonRef: 'pk_1',
    linkedPokemon: p1Mon,
  };

  return renderToStaticMarkup(
    createElement(MapSidebar, {
      scene,
      resolvedById: { [token.id]: resolvedSelected },
      isMaster: true,
      isRoomLive: false,
      currentPlayerId: 'player_1',
      selectedToken: token,
      playersForLibrary,
      wildRoster: [wildMon],
      npcRoster,
      onSelectToken: vi.fn(),
      onPatchToken: vi.fn(),
      onDuplicateToken: vi.fn(),
      onAdjustTokenHp: vi.fn(),
      onAdjustTokenWill: vi.fn(),
      onToggleTokenStatus: vi.fn(),
      onClearTokenStatuses: vi.fn(),
      onUploadTokenAvatar: vi.fn(),
      onLinkTokenToSheet: vi.fn(),
      onOpenLinkedSheet: vi.fn(),
      onDeleteToken: vi.fn(),
      onAddTokenFromPokemon: vi.fn(),
      onAddTokenFromTrainer: vi.fn(),
      onAddGenericToken: vi.fn(),
      onClickHotspot: vi.fn(),
      onAddHotspot: vi.fn(),
      onEditHotspot: vi.fn(),
      ...overrides,
    }),
  );
}

describe('MapSidebar & hotspotMeta i18n', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    setEnMessagesForTests(enMessages);
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
  });

  it('renders MapSidebar in Italian preserving exact legacy copy and canonical status codes', () => {
    setLanguage('it');
    const html = renderSidebar();

    expect(html).toContain(
      'aria-label="Dettagli Token, Punti Interattivi e Iniziativa"',
    );
    expect(html).toContain('Token Selezionato');
    expect(html).toContain('Elettro');
    expect(html).toContain('Alleato');
    expect(html).toContain('Collega a Scheda (Roll20)');
    expect(html).toContain('— Nessun collegamento (libero) —');
    expect(html).toContain('PS Attuali');
    expect(html).toContain('1 PS');
    expect(html).toContain('PV (Volontà)');
    expect(html).toContain('1 PV');
    expect(html).toContain('Movimento');
    expect(html).toContain('6 cas. (9,0 m)');
    expect(html).toContain('Iniziativa');
    expect(html).toContain('Anelli di Stato');
    expect(html).toContain('>PAR<');
    expect(html).toContain('>BRU<');
    expect(html).toContain('>VEL<');
    expect(html).toContain('>SON<');
    expect(html).toContain('>CON<');
    expect(html).toContain('Pulisci');
    expect(html).toContain('Apri Scheda Pokémon');
    expect(html).toContain('Taglia');
    expect(html).toContain('Colore aura #267D73');
    expect(html).toContain('Nascondi');
    expect(html).toContain('Rimuovi');
    expect(html).toContain('Punti Interattivi');
    expect(html).toContain('title="Centro Pokémon"');
    expect(html).toContain('>Mod.<');
    expect(html).toContain('Ordine Iniziativa');
    expect(html).toContain('Des + Allerta');
    expect(html).toContain('<span class="sr-only">Nascosto ai giocatori</span>');
    expect(html).toContain('Libreria Token (Master)');
    expect(html).toContain('PNG &amp; Allenatori');
  });

  it('renders MapSidebar in English with localized landmarks, controls, status badges, and hotspot tooltips', () => {
    setLanguage('en');
    const html = renderSidebar();

    expect(html).toContain(
      'aria-label="Token Details, Interactive Points, and Initiative"',
    );
    expect(html).toContain('Selected Token');
    expect(html).toContain('Electric');
    expect(html).toContain('Ally');
    expect(html).toContain('Link to Sheet (Roll20)');
    expect(html).toContain('— No link (free) —');
    expect(html).toContain('Current HP');
    expect(html).toContain('1 HP');
    expect(html).toContain('>Will<');
    expect(html).toContain('1 Will');
    expect(html).toContain('Movement');
    expect(html).toContain('6 cells (9.0 m)');
    expect(html).toContain('Initiative');
    expect(html).toContain('Status Rings');
    // Render-time localized badges while keeping canonical persistence codes
    expect(html).toContain('>PAR<');
    expect(html).toContain('>BRN<');
    expect(html).toContain('>PSN<');
    expect(html).toContain('>SLP<');
    expect(html).toContain('>CNF<');
    expect(html).toContain('>Clear<');
    expect(html).toContain('Open Pokémon Sheet');
    expect(html).toContain('>Size<');
    expect(html).toContain('Aura color #267D73');
    expect(html).toContain('>Hide<');
    expect(html).toContain('>Remove<');
    expect(html).toContain('Interactive Points');
    expect(html).toContain('title="Pokémon Center"');
    expect(html).toContain('>Edit<');
    expect(html).toContain('Initiative Order');
    expect(html).toContain('Dex + Alert');
    expect(html).toContain('<span class="sr-only">Hidden from players</span>');
    expect(html).toContain('Token Library (Master)');
    expect(html).toContain('NPCs &amp; Trainers');

    // No untranslated Italian chrome remains in EN
    expect(html).not.toContain('Token Selezionato');
    expect(html).not.toContain('Anelli di Stato');
    expect(html).not.toContain('Ordine Iniziativa');
    expect(html).not.toContain('Punti Interattivi');
    expect(html).not.toContain('Libreria Token');
    expect(html).not.toContain('Nascosto ai giocatori');
  });

  it('renders localized empty states and masked details in English', () => {
    setLanguage('en');
    const emptyScene = makeScene({ tokens: [], hotspots: [] });
    const emptyHtml = renderSidebar({
      scene: emptyScene,
      selectedToken: null,
      isMaster: false,
      playersForLibrary: [],
      wildRoster: [],
      npcRoster: [],
    });

    expect(emptyHtml).toContain(
      'No token selected. Click a token on the map or add one from the library.',
    );
    expect(emptyHtml).toContain('No interactive points on this map.');
    expect(emptyHtml).toContain('Add tokens to track turn order.');
    expect(emptyHtml).toContain('My Tokens');

    const enemyToken = makeToken({
      id: 'tok_enemy',
      affiliation: 'enemy',
      ownerPlayerId: 'master',
    });
    const maskedHtml = renderSidebar({
      scene: makeScene({ tokens: [enemyToken] }),
      selectedToken: enemyToken,
      resolvedById: {},
      isMaster: false,
      isRoomLive: true,
      hideEnemyDetails: true,
    });
    expect(maskedHtml).toContain('HP, Will, and stats hidden by the Master.');
  });

  it('persists canonical 3-letter status codes while localizing all 8 status badges at render time', () => {
    // Source guardrail: MapSidebar passes canonical st.id to onToggleTokenStatus
    expect(mapSidebarSource).toContain(
      'onToggleTokenStatus(selectedToken, st.id)',
    );
    expect(mapSidebarSource).toContain('displayStatuses.includes(st.id)');
    expect(mapSidebarSource).toContain('getLocalizedTokenStatusBadge(st.id, lang)');
    expect(mapSidebarSource).toContain('getHotspotKindLabel(hs.kind, lang)');
    expect(mapSidebarSource).not.toContain('HOTSPOT_KIND_META');

    const expected: Array<[string, string, string]> = [
      ['PAR', 'PAR', 'PAR'],
      ['BRU', 'BRU', 'BRN'],
      ['VEL', 'VEL', 'PSN'],
      ['SON', 'SON', 'SLP'],
      ['CON', 'CON', 'CNF'],
      ['GEL', 'GEL', 'FRZ'],
      ['INN', 'INN', 'INF'],
      ['DIS', 'DIS', 'DIS'],
    ];
    for (const [code, itLabel, enLabel] of expected) {
      expect(getLocalizedTokenStatusBadge(code, 'it')).toBe(itLabel);
      expect(getLocalizedTokenStatusBadge(code, 'en')).toBe(enLabel);
    }
  });

  it('resolves hotspot kind metadata and localized labels for every hotspot kind', () => {
    const kinds = Object.keys(HOTSPOT_KIND_META) as MapHotspotActionKind[];
    for (const kind of kinds) {
      const meta = getHotspotKindMeta(kind);
      expect(meta.labelKey).toBe(HOTSPOT_KIND_META[kind].labelKey);
      expect(getHotspotKindLabel(kind, 'it').trim().length).toBeGreaterThan(0);
      expect(getHotspotKindLabel(kind, 'en').trim().length).toBeGreaterThan(0);
    }
    expect(getHotspotKindMeta('unknown' as MapHotspotActionKind)).toBe(
      HOTSPOT_KIND_META.info,
    );
  });

  it('renders placement badges, batch deploy buttons, Svuota Token, and inline initiative controls in IT and EN', () => {
    const placedTrainerToken = makeToken({
      id: 'tok_trainer_1',
      kind: 'trainer',
      name: 'Ash',
      linkedTrainerPlayerId: 'player_1',
      initiative: 8,
    });
    const placedPokemonToken = makeToken({
      id: 'tok_pkmn_1',
      kind: 'pokemon',
      name: 'Sparky',
      linkedPokemonRefId: 'pk_1',
      initiative: 12,
    });
    const scene = makeScene({
      tokens: [placedTrainerToken, placedPokemonToken],
    });

    setLanguage('it');
    const itHtml = renderSidebar({
      scene,
      activeTurnTokenId: 'tok_pkmn_1',
      isMaster: true,
    });
    expect(itHtml).toContain('In mappa');
    expect(itHtml).toContain('Schiera Squadra');
    expect(itHtml).toContain('Schiera Selvatici');
    expect(itHtml).toContain('Schiera PNG');
    expect(itHtml).toContain('Svuota Token');
    expect(itHtml).toContain('Imposta turno: Sparky');
    expect(itHtml).toContain('Diminuisci iniziativa di Sparky');
    expect(itHtml).toContain('Aumenta iniziativa di Sparky');
    expect(itHtml).toContain('Aggiungi un’altra copia di Sparky');

    setLanguage('en');
    const enHtml = renderSidebar({
      scene,
      activeTurnTokenId: 'tok_pkmn_1',
      isMaster: true,
    });
    expect(enHtml).toContain('On map');
    expect(enHtml).toContain('Deploy Team');
    expect(enHtml).toContain('Deploy Wild');
    expect(enHtml).toContain('Deploy NPCs');
    expect(enHtml).toContain('Clear Tokens');
    expect(enHtml).toContain('Set turn: Sparky');
    expect(enHtml).toContain('Decrease initiative for Sparky');
    expect(enHtml).toContain('Increase initiative for Sparky');
    expect(enHtml).toContain('Add another copy of Sparky');
  });
});
