import {
  calculateDerivedStats,
  calculateTrainerDerivedStats,
  normalizeTrainer,
} from '../../engine';
import {
  getLanguage,
  getLocalizedRankLabel,
  getLocalizedStatusLabel,
  translate,
  type AppLanguage,
  type BilingualLabel,
} from '../../i18n';
import {
  buildSyntheticTrainerFromRoomPlayer,
  type RoomPlayerEntry,
} from '../../services/roomHelpers';
import type {
  ActiveStatus,
  DefenseRuleMode,
  MapToken,
  NpcTrainer,
  PokemonInstance,
  PokemonSpecies,
  StatusAilmentId,
  Trainer,
} from '../../types';

const TOKEN_STATUS_CODE_TO_ID: Record<string, StatusAilmentId> = {
  PAR: 'paralysis',
  BRU: 'burn1',
  VEL: 'poison',
  SON: 'sleep',
  CON: 'confusion',
  GEL: 'frozen',
  INN: 'infatuation',
  DIS: 'disabled',
};

function statusIdToTokenCode(id: StatusAilmentId): string {
  switch (id) {
    case 'paralysis':
      return 'PAR';
    case 'burn1':
    case 'burn2':
    case 'burn3':
      return 'BRU';
    case 'poison':
    case 'badlyPoisoned':
      return 'VEL';
    case 'sleep':
      return 'SON';
    case 'confusion':
      return 'CON';
    case 'frozen':
      return 'GEL';
    case 'infatuation':
      return 'INN';
    case 'disabled':
      return 'DIS';
  }
}

export function activeStatusesToTokenCodes(
  statuses: readonly ActiveStatus[] | undefined,
): string[] {
  if (!statuses || statuses.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const st of statuses) {
    const code = statusIdToTokenCode(st.id);
    if (!seen.has(code)) {
      seen.add(code);
      out.push(code);
    }
  }
  return out;
}

const TOKEN_STATUS_BADGE_LABELS: Record<string, BilingualLabel> = {
  PAR: { it: 'PAR', en: 'PAR' },
  BRU: { it: 'BRU', en: 'BRN' },
  VEL: { it: 'VEL', en: 'PSN' },
  SON: { it: 'SON', en: 'SLP' },
  CON: { it: 'CON', en: 'CNF' },
  GEL: { it: 'GEL', en: 'FRZ' },
  INN: { it: 'INN', en: 'INF' },
  DIS: { it: 'DIS', en: 'DIS' },
};

export function getLocalizedTokenStatusBadge(
  code: string,
  lang: AppLanguage = getLanguage(),
): string {
  const entry = Object.prototype.hasOwnProperty.call(
    TOKEN_STATUS_BADGE_LABELS,
    code,
  )
    ? TOKEN_STATUS_BADGE_LABELS[code]
    : undefined;
  if (!entry) return code;
  return entry[lang] ?? entry.it ?? code;
}

export function getLocalizedTokenStatusName(
  code: string,
  lang: AppLanguage = getLanguage(),
): string {
  const statusId = Object.prototype.hasOwnProperty.call(
    TOKEN_STATUS_CODE_TO_ID,
    code,
  )
    ? TOKEN_STATUS_CODE_TO_ID[code]
    : undefined;
  if (!statusId) return code;
  return getLocalizedStatusLabel(statusId, lang);
}

export function toggleActiveStatusByTokenCode(
  statuses: readonly ActiveStatus[] | undefined,
  code: string,
): ActiveStatus[] {
  const targetId = Object.prototype.hasOwnProperty.call(
    TOKEN_STATUS_CODE_TO_ID,
    code,
  )
    ? TOKEN_STATUS_CODE_TO_ID[code]
    : undefined;
  if (!targetId) return [...(statuses ?? [])];
  const list = [...(statuses ?? [])];
  const matchesCode = (id: StatusAilmentId) => statusIdToTokenCode(id) === code;
  if (list.some((s) => matchesCode(s.id))) {
    return list.filter((s) => !matchesCode(s.id));
  }
  return [
    ...list,
    {
      id: targetId,
      roundsElapsed: 0,
      treatmentSuccesses: 0,
    },
  ];
}

export interface TokenSheetResolveIndex {
  npcById: ReadonlyMap<string, NpcTrainer>;
  npcTeamByNpcId: ReadonlyMap<string, ReadonlyMap<string, PokemonInstance>>;
  wildById: ReadonlyMap<string, PokemonInstance>;
  localTeamById: ReadonlyMap<string, PokemonInstance>;
  playerTeamByPlayerId: ReadonlyMap<string, ReadonlyMap<string, PokemonInstance>>;
  roomPokemonByInstanceId: ReadonlyMap<
    string,
    { pokemon: PokemonInstance; ownerPlayerId: string; ownerName: string }
  >;
}

export interface TokenSheetResolveContext {
  isRoomLive: boolean;
  localPlayerId: string;
  localTrainer: Trainer;
  localTeam: readonly PokemonInstance[];
  players: Record<string, RoomPlayerEntry>;
  wildRoster: readonly PokemonInstance[];
  npcRoster: readonly NpcTrainer[];
  speciesMap: Record<string, PokemonSpecies>;
  defenseMode: DefenseRuleMode;
  rosterIndex?: TokenSheetResolveIndex;
  lang?: AppLanguage;
}

export function buildTokenSheetResolveIndex(
  ctx: Omit<TokenSheetResolveContext, 'rosterIndex'>,
): TokenSheetResolveIndex {
  const npcById = new Map<string, NpcTrainer>();
  const npcTeamByNpcId = new Map<string, Map<string, PokemonInstance>>();
  for (const npc of ctx.npcRoster) {
    if (!npcById.has(npc.id)) {
      npcById.set(npc.id, npc);
      if (Array.isArray(npc.team) && npc.team.length > 0) {
        const teamMap = new Map<string, PokemonInstance>();
        for (const member of npc.team) {
          if (!teamMap.has(member.instanceId)) {
            teamMap.set(member.instanceId, member);
          }
        }
        npcTeamByNpcId.set(npc.id, teamMap);
      }
    }
  }

  const wildById = new Map<string, PokemonInstance>();
  for (const wild of ctx.wildRoster) {
    if (!wildById.has(wild.instanceId)) {
      wildById.set(wild.instanceId, wild);
    }
  }

  const localTeamById = new Map<string, PokemonInstance>();
  for (const member of ctx.localTeam) {
    if (!localTeamById.has(member.instanceId)) {
      localTeamById.set(member.instanceId, member);
    }
  }

  const playerTeamByPlayerId = new Map<string, Map<string, PokemonInstance>>();
  const roomPokemonByInstanceId = new Map<
    string,
    { pokemon: PokemonInstance; ownerPlayerId: string; ownerName: string }
  >();
  if (ctx.isRoomLive) {
    for (const [playerKey, pl] of Object.entries(ctx.players)) {
      if (!Array.isArray(pl?.team) || pl.team.length === 0) continue;
      const teamMap = new Map<string, PokemonInstance>();
      for (const member of pl.team) {
        if (!teamMap.has(member.instanceId)) {
          teamMap.set(member.instanceId, member);
        }
        if (!roomPokemonByInstanceId.has(member.instanceId)) {
          roomPokemonByInstanceId.set(member.instanceId, {
            pokemon: member,
            ownerPlayerId: pl.playerId,
            ownerName: pl.trainerName,
          });
        }
      }
      playerTeamByPlayerId.set(playerKey, teamMap);
    }
  }

  return {
    npcById,
    npcTeamByNpcId,
    wildById,
    localTeamById,
    playerTeamByPlayerId,
    roomPokemonByInstanceId,
  };
}

export interface ResolvedTokenView {
  token: MapToken;
  isLinked: boolean;
  linkType: 'trainer' | 'pokemon' | 'npc' | 'none';
  linkLabel: string;
  name: string;
  avatarUrl?: string;
  speciesId?: string;
  species?: PokemonSpecies;
  types: string[];
  ownerName?: string;
  currentHp: number;
  maxHp: number;
  currentWill?: number;
  maxWill?: number;
  initiative: number;
  movementCells: number;
  statuses: string[];
  statsSummary: Array<{ label: string; value: string }>;
  linkedPlayerId?: string;
  linkedPokemonRef?: string;
  linkedPokemon?: PokemonInstance;
  linkedNpc?: NpcTrainer;
}

function findPokemonByRef(
  refId: string,
  ctx: TokenSheetResolveContext,
  lang: AppLanguage,
): { pokemon: PokemonInstance; ownerPlayerId?: string; ownerName?: string } | null {
  if (!refId) return null;
  const idx = ctx.rosterIndex;
  const wildOwnerLabel = translate('map.token.wildOwner', undefined, lang);
  const defaultTrainerOwnerLabel = translate(
    'map.token.defaultTrainerOwner',
    undefined,
    lang,
  );

  // Supporta Pokémon della squadra di un PNG: `npc:<npcId>:<instanceId>`
  if (refId.startsWith('npc:')) {
    const rest = refId.slice(4);
    const sepIdx = rest.indexOf(':');
    if (sepIdx !== -1) {
      const npcId = rest.slice(0, sepIdx);
      const instanceId = rest.slice(sepIdx + 1);
      const npc = idx
        ? idx.npcById.get(npcId)
        : ctx.npcRoster.find((n) => n.id === npcId);
      const pkmn = idx
        ? idx.npcTeamByNpcId.get(npcId)?.get(instanceId)
        : npc?.team?.find((m) => m.instanceId === instanceId);
      if (npc && pkmn) {
        return {
          pokemon: pkmn,
          ownerPlayerId: `npc:${npc.id}`,
          ownerName: npc.name,
        };
      }
    }
  }

  if (ctx.isRoomLive) {
    const colonIdx = refId.indexOf(':');
    if (colonIdx !== -1) {
      const ownerId = refId.slice(0, colonIdx);
      const instanceId = refId.slice(colonIdx + 1);
      if (ownerId === 'wild') {
        const w = idx
          ? idx.wildById.get(instanceId)
          : ctx.wildRoster.find((p) => p.instanceId === instanceId);
        if (w) return { pokemon: w, ownerPlayerId: 'wild', ownerName: wildOwnerLabel };
      } else {
        const pl = ctx.players[ownerId];
        const p = idx
          ? idx.playerTeamByPlayerId.get(ownerId)?.get(instanceId)
          : pl?.team?.find((m) => m.instanceId === instanceId);
        if (pl && p) {
          return {
            pokemon: p,
            ownerPlayerId: pl.playerId,
            ownerName: pl.trainerName,
          };
        }
      }
    }
    if (idx) {
      const hit = idx.roomPokemonByInstanceId.get(refId);
      if (hit) return hit;
    } else {
      for (const pl of Object.values(ctx.players)) {
        const p = pl.team?.find((m) => m.instanceId === refId);
        if (p) {
          return {
            pokemon: p,
            ownerPlayerId: pl.playerId,
            ownerName: pl.trainerName,
          };
        }
      }
    }
  } else {
    const colonIdx = refId.indexOf(':');
    if (colonIdx !== -1) {
      const ownerId = refId.slice(0, colonIdx);
      const instanceId = refId.slice(colonIdx + 1);
      if (ownerId === 'wild') {
        const w = idx
          ? idx.wildById.get(instanceId)
          : ctx.wildRoster.find((p) => p.instanceId === instanceId);
        if (w) return { pokemon: w, ownerPlayerId: 'wild', ownerName: wildOwnerLabel };
      } else {
        const p = idx
          ? idx.localTeamById.get(instanceId)
          : ctx.localTeam.find((m) => m.instanceId === instanceId);
        if (p) {
          return {
            pokemon: p,
            ownerPlayerId: ctx.localPlayerId,
            ownerName: ctx.localTrainer.name || defaultTrainerOwnerLabel,
          };
        }
      }
    }
    const p = idx
      ? idx.localTeamById.get(refId)
      : ctx.localTeam.find((m) => m.instanceId === refId);
    if (p) {
      return {
        pokemon: p,
        ownerPlayerId: ctx.localPlayerId,
        ownerName: ctx.localTrainer.name || defaultTrainerOwnerLabel,
      };
    }
  }

  const w = idx
    ? idx.wildById.get(refId)
    : ctx.wildRoster.find((p) => p.instanceId === refId);
  if (w) return { pokemon: w, ownerPlayerId: 'wild', ownerName: wildOwnerLabel };

  return null;
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * Risolve in tempo reale i dati Roll20 di un token leggendoli dalla scheda
 * collegata (Allenatore, Pokémon o PNG) quando disponibile.
 */
export function resolveTokenLiveSheet(
  token: MapToken,
  ctx: TokenSheetResolveContext,
): ResolvedTokenView {
  const lang = ctx.lang ?? getLanguage();

  // 1) Token collegato a scheda Allenatore
  if (token.linkedTrainerPlayerId) {
    let trainer: Trainer | null = null;
    let resolvedPlayerId = token.linkedTrainerPlayerId;
    if (ctx.isRoomLive) {
      const entry = ctx.players[token.linkedTrainerPlayerId];
      if (entry) {
        trainer = buildSyntheticTrainerFromRoomPlayer(entry);
        resolvedPlayerId = entry.playerId;
      }
    } else if (
      token.linkedTrainerPlayerId === ctx.localPlayerId ||
      token.linkedTrainerPlayerId === 'local'
    ) {
      trainer = normalizeTrainer(ctx.localTrainer);
    }

    if (trainer) {
      const derived = calculateTrainerDerivedStats(trainer);
      const maxHp = Math.max(
        1,
        finiteOr(derived.maxHp, finiteOr(token.maxHp, 5)),
      );
      const maxWill = Math.max(
        1,
        finiteOr(derived.maxWill, finiteOr(token.maxWill, 3)),
      );
      const currentHp =
        typeof trainer.currentHp === 'number' && Number.isFinite(trainer.currentHp)
          ? Math.max(0, Math.min(maxHp, trainer.currentHp))
          : maxHp;
      const currentWill =
        typeof trainer.currentWill === 'number' &&
        Number.isFinite(trainer.currentWill)
          ? Math.max(0, Math.min(maxWill, trainer.currentWill))
          : maxWill;
      const rankLabel = getLocalizedRankLabel(trainer.rank, lang);
      const trainerDisplayName =
        trainer.name ||
        translate('map.token.defaultTrainerOwner', undefined, lang);

      return {
        token,
        isLinked: true,
        linkType: 'trainer',
        linkLabel: translate(
          'map.token.trainerLinkLabel',
          { name: trainerDisplayName },
          lang,
        ),
        name: trainer.name || token.name,
        avatarUrl: trainer.avatarUrl || token.customImageUrl,
        types: [],
        ownerName: trainer.name || token.ownerName,
        currentHp,
        maxHp,
        currentWill,
        maxWill,
        initiative: token.initiative,
        movementCells: token.movementCells,
        statuses: activeStatusesToTokenCodes(trainer.statuses),
        statsSummary: [
          {
            label: translate('map.token.stat.str', undefined, lang),
            value: String(trainer.strength),
          },
          {
            label: translate('map.token.stat.dex', undefined, lang),
            value: String(trainer.dexterity),
          },
          {
            label: translate('map.token.stat.vit', undefined, lang),
            value: String(trainer.vitality),
          },
          {
            label: translate('map.token.stat.ins', undefined, lang),
            value: String(trainer.insight),
          },
          {
            label: translate('map.token.stat.rank', undefined, lang),
            value: rankLabel,
          },
        ],
        linkedPlayerId: resolvedPlayerId,
      };
    }
  }

  // 2) Token collegato a scheda Pokémon (Squadra o Selvatico)
  if (token.linkedPokemonRefId) {
    const found = findPokemonByRef(token.linkedPokemonRefId, ctx, lang);
    if (found) {
      const pkmn = found.pokemon;
      const sp = ctx.speciesMap[pkmn.speciesId];
      const displaySpecies = pkmn.transformedState?.copiedSpeciesId
        ? (ctx.speciesMap[pkmn.transformedState.copiedSpeciesId] ?? sp)
        : sp;
      const stats = sp
        ? calculateDerivedStats(pkmn, sp, ctx.defenseMode)
        : null;
      const maxHp = Math.max(
        1,
        finiteOr(stats?.maxHp, finiteOr(token.maxHp, 6)),
      );
      const maxWill = Math.max(
        1,
        finiteOr(stats?.maxWill, finiteOr(token.maxWill, 4)),
      );
      const currentHp =
        typeof pkmn.currentHp === 'number' && Number.isFinite(pkmn.currentHp)
          ? Math.max(0, Math.min(maxHp, pkmn.currentHp))
          : maxHp;
      const currentWill =
        typeof pkmn.currentWill === 'number' && Number.isFinite(pkmn.currentWill)
          ? Math.max(0, Math.min(maxWill, pkmn.currentWill))
          : maxWill;

      return {
        token,
        isLinked: true,
        linkType: 'pokemon',
        linkLabel: translate(
          'map.token.pokemonLinkLabel',
          { name: pkmn.nickname },
          lang,
        ),
        name: pkmn.nickname || token.name,
        avatarUrl: token.customImageUrl,
        speciesId: pkmn.speciesId,
        species: displaySpecies,
        types: sp?.types ?? (token.typePrimary ? [token.typePrimary] : []),
        ownerName: found.ownerName ?? token.ownerName,
        currentHp,
        maxHp,
        currentWill,
        maxWill,
        initiative: token.initiative,
        movementCells: token.movementCells,
        statuses: activeStatusesToTokenCodes(pkmn.statuses),
        statsSummary: [
          {
            label: translate('map.token.stat.str', undefined, lang),
            value: String(pkmn.attributes?.strength ?? 1),
          },
          {
            label: translate('map.token.stat.dex', undefined, lang),
            value: String(pkmn.attributes?.dexterity ?? 1),
          },
          {
            label: translate('map.token.stat.vit', undefined, lang),
            value: String(pkmn.attributes?.vitality ?? 1),
          },
          {
            label: translate('map.token.stat.spe', undefined, lang),
            value: String(pkmn.attributes?.special ?? 1),
          },
          {
            label: translate('map.token.stat.ins', undefined, lang),
            value: String(pkmn.attributes?.insight ?? 1),
          },
          {
            label: translate('map.token.stat.defSpDef', undefined, lang),
            value: stats
              ? `${stats.effectiveDefense}/${stats.effectiveSpDefense}`
              : '—',
          },
        ],
        linkedPlayerId:
          found.ownerPlayerId &&
          found.ownerPlayerId !== 'wild' &&
          !found.ownerPlayerId.startsWith('npc:')
            ? found.ownerPlayerId
            : undefined,
        linkedPokemonRef: token.linkedPokemonRefId,
        linkedPokemon: pkmn,
      };
    }
  }

  // 3) Token collegato a PNG
  if (token.linkedNpcId) {
    const npc = ctx.rosterIndex
      ? ctx.rosterIndex.npcById.get(token.linkedNpcId)
      : ctx.npcRoster.find((n) => n.id === token.linkedNpcId);
    if (npc) {
      return {
        token,
        isLinked: true,
        linkType: 'npc',
        linkLabel: translate('map.token.npcLinkLabel', { name: npc.name }, lang),
        name: npc.name || token.name,
        avatarUrl: npc.avatarUrl || token.customImageUrl,
        types: [],
        ownerName: translate('map.token.npcOwner', undefined, lang),
        currentHp: token.currentHp,
        maxHp: token.maxHp,
        currentWill: token.currentWill,
        maxWill: token.maxWill,
        initiative: token.initiative,
        movementCells: token.movementCells,
        statuses: token.statuses,
        statsSummary: [
          {
            label: translate('map.token.stat.team', undefined, lang),
            value: translate(
              'map.token.stat.teamValue',
              { count: npc.team?.length ?? 0 },
              lang,
            ),
          },
          {
            label: translate('map.token.stat.role', undefined, lang),
            value:
              npc.title || translate('map.token.npcDefaultRole', undefined, lang),
          },
        ],
        linkedNpc: npc,
      };
    }
  }

  // 4) Fallback: token libero
  const fallbackSpecies = token.speciesId
    ? ctx.speciesMap[token.speciesId]
    : undefined;
  return {
    token,
    isLinked: false,
    linkType: 'none',
    linkLabel: translate('map.token.freeLinkLabel', undefined, lang),
    name: token.name,
    avatarUrl: token.customImageUrl,
    speciesId: token.speciesId,
    species: fallbackSpecies,
    types: token.typePrimary ? [token.typePrimary] : [],
    ownerName: token.ownerName,
    currentHp: token.currentHp,
    maxHp: token.maxHp,
    currentWill: token.currentWill,
    maxWill: token.maxWill,
    initiative: token.initiative,
    movementCells: token.movementCells,
    statuses: token.statuses,
    statsSummary: [],
  };
}

export type TokenSheetTarget = 'inspector' | 'team' | 'master' | 'none';

export interface TokenSheetViewerContext {
  isRoomLive: boolean;
  isMaster: boolean;
  currentPlayerId: string;
  hasRoomPlayer: boolean;
}

export function resolveTokenSheetTarget(
  resolved: ResolvedTokenView | null | undefined,
  viewer: TokenSheetViewerContext,
): TokenSheetTarget {
  if (!resolved || !resolved.isLinked || resolved.linkType === 'none') {
    return 'none';
  }

  // NPC tokens and non-player-owned Pokémon (NPC team / wild) belong to the Master roster.
  if (resolved.linkType === 'npc' || !resolved.linkedPlayerId) {
    return viewer.isMaster ? 'master' : 'none';
  }

  // Player-linked trainer or Pokémon token.
  if (viewer.isRoomLive) {
    if (viewer.isMaster) {
      return viewer.hasRoomPlayer ? 'inspector' : 'none';
    }
    return viewer.currentPlayerId &&
      resolved.linkedPlayerId === viewer.currentPlayerId
      ? 'team'
      : 'none';
  }

  // Offline mode: local trainer/team tokens open the Team tab.
  if (
    resolved.linkedPlayerId === 'local' ||
    (viewer.currentPlayerId &&
      resolved.linkedPlayerId === viewer.currentPlayerId)
  ) {
    return 'team';
  }

  return 'none';
}
