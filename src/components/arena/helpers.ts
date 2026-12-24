import {
  calculateDerivedStats,
  findNpcTrainerForPokemon,
  normalizeTrainer,
  stripWildNicknameSuffix,
  type TurnTrackerCombatantInput,
} from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import {
  resolveRoomCombatant,
  type RoomCombatant,
} from '../../services/roomHelpers';
import type {
  ArenaState,
  BattlefieldState,
  CombatLogEntry,
  CombatantTurnEntry,
  CombatantTurnSide,
  DefenseRuleMode,
  NpcTrainer,
  PendingReactionPrompt,
  PokeBallId,
  PokemonInstance,
  StatModifiers,
  StatusAilmentId,
  Trainer,
  WeatherId,
} from '../../types';
import type {
  CombatantOwnerBadge,
  MasterBannerToneStylesMap,
} from './types';

export const BALL_IDS: PokeBallId[] = [
  'poke-ball',
  'great-ball',
  'ultra-ball',
  'dusk-ball',
  'fast-ball',
  'heavy-ball',
  'quick-ball',
  'luxury-ball',
  'net-ball',
  'dive-ball',
  'timer-ball',
  'heal-ball',
  'repeat-ball',
  'premier-ball',
  'nest-ball',
  'safari-ball',
  'dynamax-ball',
  'master-ball',
];

export const MODIFIER_KEYS: Array<{ key: keyof StatModifiers; label: string }> = [
  { key: 'strength', label: 'For' },
  { key: 'special', label: 'Spe' },
  { key: 'dexterity', label: 'Des' },
  { key: 'defense', label: 'Dif' },
  { key: 'spDefense', label: 'D.Sp' },
  { key: 'accuracy', label: 'Prec' },
];

export const MODIFIER_LABELS_IT: Record<keyof StatModifiers, string> = {
  strength: 'Forza',
  special: 'Speciale',
  dexterity: 'Destrezza',
  defense: 'Difesa',
  spDefense: 'Dif. Sp.',
  accuracy: 'Precisione',
};

export const STATUS_OPTIONS: StatusAilmentId[] = [
  'burn1',
  'burn2',
  'burn3',
  'paralysis',
  'poison',
  'badlyPoisoned',
  'sleep',
  'confusion',
  'frozen',
];

export const MASTER_BANNER_TONE_STYLES: MasterBannerToneStylesMap = {
  action_you: {
    container:
      'border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-accent-emerald)]/12',
    dot: 'bg-[var(--pr-accent-emerald)]',
    badge:
      'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/20 text-[var(--pr-accent-emerald)]',
  },
  reaction_you: {
    container:
      'border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-accent-crimson)]/12',
    dot: 'bg-[var(--pr-accent-crimson)] animate-pulse',
    badge:
      'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/20 text-[var(--pr-accent-crimson)]',
  },
  waiting: {
    container:
      'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/10',
    dot: 'bg-[var(--pr-accent-sky)] animate-pulse',
    badge:
      'border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/15 text-[var(--pr-accent-sky)]',
  },
  paused: {
    container:
      'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/12',
    dot: 'bg-[var(--pr-accent-gold)]',
    badge:
      'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/20 text-[var(--pr-accent-gold)]',
  },
  warning: {
    container:
      'border-[var(--pr-accent-crimson)]/55 bg-[var(--pr-accent-crimson)]/12',
    dot: 'bg-[var(--pr-accent-crimson)]',
    badge:
      'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/20 text-[var(--pr-accent-crimson)]',
  },
  round_end: {
    container:
      'border-[var(--pr-accent-emerald)]/55 bg-[var(--pr-accent-emerald)]/12',
    dot: 'bg-[var(--pr-accent-emerald)]',
    badge:
      'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/20 text-[var(--pr-accent-emerald)]',
  },
  idle: {
    container: 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)]',
    dot: 'bg-[var(--pr-text-muted)]',
    badge:
      'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]',
  },
};

export function resolveCombatantOwnerBadge(params: {
  pkmn: PokemonInstance | null;
  refId: string | null;
  isLive: boolean;
  roomCombatants: readonly RoomCombatant[];
  npcRoster: readonly NpcTrainer[];
  activeNpcTrainerId?: string | null;
  localTrainerName: string;
}): CombatantOwnerBadge {
  const {
    pkmn,
    refId,
    isLive,
    roomCombatants,
    npcRoster,
    activeNpcTrainerId,
    localTrainerName,
  } = params;
  if (pkmn) {
    const npc = findNpcTrainerForPokemon(
      npcRoster,
      pkmn.instanceId,
      activeNpcTrainerId,
    );
    if (npc) {
      return { kind: 'npc', label: npc.name };
    }
  }
  if (isLive && refId) {
    const rc = resolveRoomCombatant([...roomCombatants], refId);
    if (rc && rc.ownerId !== 'wild') {
      return { kind: 'player', label: rc.ownerName || 'Allenatore' };
    }
  }
  if (pkmn?.isWild) {
    return { kind: 'wild', label: 'Selvatico' };
  }
  if (!isLive && pkmn) {
    return { kind: 'player', label: localTrainerName || 'Allenatore' };
  }
  return { kind: 'wild', label: 'Selvatico' };
}

export function formatCombatantDisplayName(
  pkmn: PokemonInstance | null | undefined,
  isNpcOwned = false,
): string {
  if (!pkmn) return '—';
  if (pkmn.isWild || isNpcOwned) {
    return stripWildNicknameSuffix(pkmn.nickname);
  }
  return pkmn.nickname;
}

export function sanitizeTwoTurnState(p: PokemonInstance): PokemonInstance {
  if (!p.chargingMove && !p.outOfRange) return p;
  const isInterrupted =
    p.currentHp <= 0 ||
    Boolean(p.flinched) ||
    p.statuses.some((s) => s.id === 'sleep' || s.id === 'frozen');
  if (!isInterrupted) return p;
  return {
    ...p,
    chargingMove: null,
    outOfRange: null,
  };
}

export function createCombatLogEntry(
  round: number,
  kind: CombatLogEntry['kind'],
  text: string,
  suffix = '',
): CombatLogEntry {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${suffix}`,
    timestamp: new Date().toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    round,
    kind,
    text,
  };
}

export function resolveAbilityNameIt(data: GameData, abilityId: string): string {
  const exact = data.abilitiesMap[abilityId];
  if (exact) return exact.nameIt;
  const norm = abilityId.trim().toLowerCase();
  const found = data.abilities.find(
    (a) =>
      a.id.toLowerCase() === norm ||
      a.name.toLowerCase() === norm ||
      a.nameIt.toLowerCase() === norm,
  );
  return found?.nameIt ?? abilityId;
}

export function resolveCombatantByRefPure(params: {
  refId: string | null;
  isLive: boolean;
  roomCombatants: RoomCombatant[];
  allLocalCombatants: readonly PokemonInstance[];
  combatantsById: Record<string, PokemonInstance | undefined>;
}): PokemonInstance | null {
  const { refId, isLive, roomCombatants, allLocalCombatants, combatantsById } =
    params;
  if (!refId) return null;
  if (isLive) {
    return resolveRoomCombatant(roomCombatants, refId)?.pokemon ?? null;
  }
  return (
    allLocalCombatants.find((p) => p.instanceId === refId) ??
    combatantsById[refId] ??
    null
  );
}

export function resolveTrainerEntryHpPure(params: {
  entry: CombatantTurnEntry;
  isLive: boolean;
  roomPlayerId: string | null;
  trainer: Trainer;
}): number {
  const { entry, isLive, roomPlayerId, trainer } = params;
  const isSelfTrainer =
    entry.refId === 'trainer:local' ||
    (isLive && roomPlayerId && entry.ownerId === roomPlayerId);
  if (isSelfTrainer) {
    const normT = normalizeTrainer(trainer);
    return normT.currentHp ?? Math.max(1, (normT.vitality ?? 1) + 4);
  }
  return 5;
}

export function buildHpByRefIdPure(params: {
  isLive: boolean;
  roomCombatants: readonly RoomCombatant[];
  allLocalCombatants: readonly PokemonInstance[];
  turnEntries: readonly CombatantTurnEntry[];
  roomPlayerId: string | null;
  trainer: Trainer;
  overrides?: Record<string, number>;
}): Record<string, number> {
  const {
    isLive,
    roomCombatants,
    allLocalCombatants,
    turnEntries,
    roomPlayerId,
    trainer,
    overrides,
  } = params;
  const map: Record<string, number> = {};
  if (isLive) {
    for (const c of roomCombatants) {
      map[c.refId] = c.pokemon.currentHp;
    }
  } else {
    for (const p of allLocalCombatants) {
      map[p.instanceId] = p.currentHp;
    }
  }
  for (const entry of turnEntries) {
    if (entry.entityKind === 'trainer') {
      map[entry.refId] = resolveTrainerEntryHpPure({
        entry,
        isLive,
        roomPlayerId,
        trainer,
      });
    }
  }
  if (overrides) {
    for (const [k, v] of Object.entries(overrides)) {
      map[k] = v;
    }
  }
  return map;
}

export function buildTurnCombatantInputPure(params: {
  refId: string;
  attackerRefId: string | null;
  defenderRefId: string | null;
  activeArena: ArenaState;
  activeWeather: WeatherId;
  activeBattlefield: BattlefieldState;
  activeDefenseMode: DefenseRuleMode;
  isLive: boolean;
  roomCombatants: RoomCombatant[];
  allLocalCombatants: readonly PokemonInstance[];
  team: readonly PokemonInstance[];
  speciesMap: GameData['speciesMap'];
}): TurnTrackerCombatantInput | null {
  const {
    refId,
    attackerRefId,
    defenderRefId,
    activeArena,
    activeWeather,
    activeBattlefield,
    activeDefenseMode,
    isLive,
    roomCombatants,
    allLocalCombatants,
    team,
    speciesMap,
  } = params;
  const isAtkRef = refId === attackerRefId;
  const isDefRef = refId === defenderRefId;
  const sideMods = isAtkRef
    ? activeArena.attackerModifiers
    : isDefRef
      ? activeArena.defenderModifiers
      : undefined;
  const derivedOpts = {
    weather: activeWeather,
    terrain: activeBattlefield.terrain,
    tailwindActive: isAtkRef
      ? (activeBattlefield.attackerTailwindRounds ?? 0) > 0
      : isDefRef
        ? (activeBattlefield.defenderTailwindRounds ?? 0) > 0
        : false,
  };
  if (isLive) {
    const rc = resolveRoomCombatant(roomCombatants, refId);
    if (!rc) return null;
    const sp = speciesMap[rc.pokemon.speciesId];
    if (!sp) return null;
    const dv = calculateDerivedStats(
      rc.pokemon,
      sp,
      activeDefenseMode,
      sideMods,
      derivedOpts,
    );
    const side: CombatantTurnSide = rc.ownerId === 'wild' ? 'foes' : 'players';
    return {
      refId: rc.refId,
      ownerId: rc.ownerId,
      displayName: rc.pokemon.nickname,
      side,
      baseInitiative: dv.baseInitiative,
      currentHp: rc.pokemon.currentHp,
    };
  }
  const pkmn = allLocalCombatants.find((p) => p.instanceId === refId);
  if (!pkmn) return null;
  const sp = speciesMap[pkmn.speciesId];
  if (!sp) return null;
  const dv = calculateDerivedStats(
    pkmn,
    sp,
    activeDefenseMode,
    sideMods,
    derivedOpts,
  );
  const isPlayerSide = team.some((p) => p.instanceId === refId);
  return {
    refId: pkmn.instanceId,
    ownerId: isPlayerSide ? 'local-player' : 'wild',
    displayName: pkmn.nickname,
    side: isPlayerSide ? 'players' : 'foes',
    baseInitiative: dv.baseInitiative,
    currentHp: pkmn.currentHp,
  };
}

export function isMasterPromptDefenderNpcOrWildPure(params: {
  prompt: PendingReactionPrompt;
  resolveCombatantByRef: (refId: string | null) => PokemonInstance | null;
  activeNpcRoster: readonly NpcTrainer[];
  activeNpcTrainerId?: string | null;
}): boolean {
  const { prompt, resolveCombatantByRef, activeNpcRoster, activeNpcTrainerId } =
    params;
  if (prompt.defenderRefId.startsWith('wild:')) return true;
  if (
    !prompt.defenderOwnerId ||
    prompt.defenderOwnerId === 'wild' ||
    prompt.defenderOwnerId === 'npc'
  ) {
    return true;
  }
  const mon = resolveCombatantByRef(prompt.defenderRefId);
  if (!mon) return false;
  if (mon.isWild) return true;
  return Boolean(
    findNpcTrainerForPokemon(activeNpcRoster, mon.instanceId, activeNpcTrainerId),
  );
}

export function resolveMasterOwnerLabelPure(params: {
  ownerId?: string;
  refId?: string;
  isLive: boolean;
  trainerName: string;
  roomPlayers?: Record<string, { trainerName: string }>;
  roomCombatants: readonly RoomCombatant[];
  activeNpcRoster: readonly NpcTrainer[];
  activeNpcTrainerId?: string | null;
  resolveCombatantByRef: (refId: string | null) => PokemonInstance | null;
}): string | null {
  const {
    ownerId,
    refId,
    isLive,
    trainerName,
    roomPlayers,
    roomCombatants,
    activeNpcRoster,
    activeNpcTrainerId,
    resolveCombatantByRef,
  } = params;
  if (refId?.startsWith('trainer:')) {
    if (refId === 'trainer:local') {
      return trainerName.trim() || 'Allenatore';
    }
    if (refId.startsWith('trainer:player:')) {
      const pid = refId.slice('trainer:player:'.length);
      return roomPlayers?.[pid]?.trainerName || 'Allenatore';
    }
    if (refId.startsWith('trainer:npc:')) {
      const npcId = refId.slice('trainer:npc:'.length);
      return activeNpcRoster.find((n) => n.id === npcId)?.name || 'Master';
    }
  }
  const pkmn = refId ? resolveCombatantByRef(refId) : null;
  if (pkmn || refId) {
    const badge = resolveCombatantOwnerBadge({
      pkmn,
      refId: refId ?? null,
      isLive,
      roomCombatants,
      npcRoster: activeNpcRoster,
      activeNpcTrainerId,
      localTrainerName: trainerName.trim() || 'Allenatore',
    });
    if (
      badge.kind === 'wild' &&
      !pkmn &&
      isLive &&
      ownerId &&
      ownerId !== 'wild' &&
      ownerId !== 'npc'
    ) {
      return roomPlayers?.[ownerId]?.trainerName || badge.label;
    }
    return badge.label;
  }
  if (ownerId === 'wild') return 'Selvatico';
  if (ownerId === 'npc') return 'Master';
  if (ownerId && isLive) {
    return roomPlayers?.[ownerId]?.trainerName || null;
  }
  return null;
}
