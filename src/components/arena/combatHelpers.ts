import {
  RANK_CONFIGS,
  buildBattleVictorySummary,
  findNpcTrainerForPokemon,
  getAliveNpcTeamPokemon,
  resolveDynamicMoveBonus,
  resolveSpecialDamageFormula,
  resolveSpecialPostMoveEffects,
} from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import type { RoomCombatant } from '../../services/roomHelpers';
import type {
  ActiveTransformation,
  CombatantTurnEntry,
  MoveData,
  NpcTrainer,
  PokemonInstance,
  PokemonSpecies,
  RankId,
  StatModifiers,
  WeatherId,
} from '../../types';
import { formatCombatantDisplayName } from './helpers';
import type {
  BenchCandidateItem,
  KoNpcPromptState,
  LastCapturedWildInfo,
  LocalCombatantGroup,
  MoveFormulaPill,
  RoomCombatantGroup,
  VictoryCandidateState,
} from './types';

export function groupRoomCombatants(params: {
  isLive: boolean;
  roomCombatants: readonly RoomCombatant[];
  activeNpcRoster: readonly NpcTrainer[];
  activeNpcTrainerId?: string | null;
}): RoomCombatantGroup[] {
  const { isLive, roomCombatants, activeNpcRoster, activeNpcTrainerId } =
    params;
  if (!isLive) return [];
  const groups: RoomCombatantGroup[] = [];
  const groupMap = new Map<string, RoomCombatant[]>();
  const groupLabels = new Map<string, string>();
  for (const c of roomCombatants) {
    let groupKey = c.ownerId;
    let label = c.isLocalOwner
      ? `Tua Squadra (${c.ownerName})`
      : `Squadra di ${c.ownerName}`;
    if (c.ownerId === 'wild') {
      const npc = findNpcTrainerForPokemon(
        activeNpcRoster,
        c.pokemon.instanceId,
        activeNpcTrainerId,
      );
      if (npc) {
        groupKey = `npc:${npc.id}`;
        label = npc.name;
      } else {
        groupKey = 'wild';
        label = 'Selvatico';
      }
    }
    if (!groupMap.has(groupKey)) {
      groupMap.set(groupKey, []);
      groupLabels.set(groupKey, label);
    }
    groupMap.get(groupKey)!.push(c);
  }
  for (const [key, items] of groupMap.entries()) {
    groups.push({ key, label: groupLabels.get(key) ?? key, items });
  }
  return groups;
}

export function groupLocalCombatants(params: {
  team: PokemonInstance[];
  wildRoster: readonly PokemonInstance[];
  activeNpcRoster: readonly NpcTrainer[];
  trainerName: string;
}): LocalCombatantGroup[] {
  const { team, wildRoster, activeNpcRoster, trainerName } = params;
  const groups: LocalCombatantGroup[] = [];
  const localTrainerLabel = trainerName.trim() || 'Squadra';
  if (team.length > 0) {
    groups.push({
      key: 'team',
      label: localTrainerLabel,
      items: team,
    });
  }
  const npcSeen = new Set<string>();
  for (const npc of activeNpcRoster) {
    const members = npc.team.map((np) => {
      npcSeen.add(np.instanceId);
      return wildRoster.find((w) => w.instanceId === np.instanceId) ?? np;
    });
    if (members.length > 0) {
      groups.push({
        key: `npc:${npc.id}`,
        label: npc.name,
        items: members,
      });
    }
  }
  const trueWilds = wildRoster.filter((w) => !npcSeen.has(w.instanceId));
  if (trueWilds.length > 0) {
    groups.push({
      key: 'wild',
      label: 'Selvatico',
      items: trueWilds,
    });
  }
  return groups;
}

export function computeKoNpcPrompt(params: {
  activeNpcRoster: readonly NpcTrainer[];
  activeNpcTrainerId?: string | null;
  attacker: PokemonInstance | null;
  attackerRefId: string | null;
  defender: PokemonInstance | null;
  defenderRefId: string | null;
}): KoNpcPromptState | null {
  const {
    activeNpcRoster,
    activeNpcTrainerId,
    attacker,
    attackerRefId,
    defender,
    defenderRefId,
  } = params;
  const checkSlot = (
    side: 'attacker' | 'defender',
    pkmn: PokemonInstance | null,
    refId: string | null,
  ): KoNpcPromptState | null => {
    if (!pkmn || !refId || pkmn.currentHp > 0) return null;
    const npc = findNpcTrainerForPokemon(
      activeNpcRoster,
      pkmn.instanceId,
      activeNpcTrainerId,
    );
    if (!npc) return null;
    const aliveMembers = getAliveNpcTeamPokemon(npc);
    if (aliveMembers.length === 0) return null;
    return {
      side,
      koPokemon: pkmn,
      koRefId: refId,
      npcTrainer: npc,
      aliveMembers,
      totalCount: npc.team.length,
    };
  };
  return (
    checkSlot('defender', defender, defenderRefId) ??
    checkSlot('attacker', attacker, attackerRefId)
  );
}

export function computeVictoryCandidate(params: {
  turnEntries: readonly CombatantTurnEntry[];
  isLive: boolean;
  roomCombatants: readonly RoomCombatant[];
  team: readonly PokemonInstance[];
  attackerCombatant: RoomCombatant | null;
  defenderCombatant: RoomCombatant | null;
  attacker: PokemonInstance | null;
  defender: PokemonInstance | null;
  activeNpcTrainer: NpcTrainer | null;
  allLocalCombatants: readonly PokemonInstance[];
  localDefender: PokemonInstance | null;
  localAttacker: PokemonInstance | null;
  lastCapturedWildInfo: LastCapturedWildInfo | null;
}): VictoryCandidateState | null {
  const {
    turnEntries,
    isLive,
    roomCombatants,
    team,
    attackerCombatant,
    defenderCombatant,
    attacker,
    defender,
    activeNpcTrainer,
    allLocalCombatants,
    localDefender,
    localAttacker,
    lastCapturedWildInfo,
  } = params;

  const getHighestRank = (
    mons: readonly PokemonInstance[],
  ): RankId | undefined => {
    let best: RankId | undefined;
    let bestTier = -1;
    for (const m of mons) {
      const tier = RANK_CONFIGS[m.rank]?.tier;
      if (tier !== undefined && tier > bestTier) {
        bestTier = tier;
        best = m.rank;
      }
    }
    return best;
  };

  const participantMap = new Map<string, PokemonInstance>();
  for (const entry of turnEntries) {
    if (entry.entityKind === 'trainer' || entry.side !== 'players') continue;
    if (isLive) {
      const c = roomCombatants.find((rc) => rc.refId === entry.refId);
      if (c && c.ownerId !== 'wild') {
        participantMap.set(c.pokemon.instanceId, c.pokemon);
      }
    } else {
      const p = team.find((tp) => tp.instanceId === entry.refId);
      if (p) participantMap.set(p.instanceId, p);
    }
  }
  if (isLive) {
    if (attackerCombatant && attackerCombatant.ownerId !== 'wild') {
      participantMap.set(
        attackerCombatant.pokemon.instanceId,
        attackerCombatant.pokemon,
      );
    }
    if (defenderCombatant && defenderCombatant.ownerId !== 'wild') {
      participantMap.set(
        defenderCombatant.pokemon.instanceId,
        defenderCombatant.pokemon,
      );
    }
  } else {
    if (attacker && !attacker.isWild) {
      participantMap.set(attacker.instanceId, attacker);
    }
    if (defender && !defender.isWild) {
      participantMap.set(defender.instanceId, defender);
    }
  }
  if (participantMap.size === 0 && !isLive) {
    for (const p of team) {
      if (p.currentHp > 0) participantMap.set(p.instanceId, p);
    }
  }
  const participantList = Array.from(participantMap.keys());
  const participantRank = getHighestRank(Array.from(participantMap.values()));

  // 1. NPC battle victory: all Pokémon in activeNpcTrainer.team are KO
  if (
    activeNpcTrainer &&
    activeNpcTrainer.team.length > 0 &&
    activeNpcTrainer.team.every((p) => p.currentHp <= 0)
  ) {
    const key = `npc:${activeNpcTrainer.id}:${activeNpcTrainer.team.map((p) => p.instanceId).join(',')}`;
    const strongestOpponentRank =
      getHighestRank(activeNpcTrainer.team) ?? activeNpcTrainer.rank;
    return {
      key,
      summary: buildBattleVictorySummary({
        encounterKind: 'npc',
        npcTrainer: activeNpcTrainer,
        participantPokemonIds: participantList,
        participantRank,
        strongestOpponentRank,
        opponentCount: activeNpcTrainer.team.length,
        outcome: 'won',
        grantVictory: true,
      }),
      reasonLabel: `Squadra di ${activeNpcTrainer.name} sconfitta`,
    };
  }

  // 2. Wild battle victory: at least 1 wild opponent involved and all wild opponents are KO or just captured
  if (!activeNpcTrainer) {
    const wildMap = new Map<string, PokemonInstance>();
    if (isLive) {
      for (const entry of turnEntries) {
        if (entry.entityKind === 'trainer' || entry.side !== 'foes') continue;
        const c = roomCombatants.find((rc) => rc.refId === entry.refId);
        if (c && c.ownerId === 'wild') {
          wildMap.set(c.pokemon.instanceId, c.pokemon);
        }
      }
      if (defenderCombatant && defenderCombatant.ownerId === 'wild') {
        wildMap.set(
          defenderCombatant.pokemon.instanceId,
          defenderCombatant.pokemon,
        );
      }
      if (attackerCombatant && attackerCombatant.ownerId === 'wild') {
        wildMap.set(
          attackerCombatant.pokemon.instanceId,
          attackerCombatant.pokemon,
        );
      }
    } else {
      for (const entry of turnEntries) {
        if (entry.entityKind === 'trainer' || entry.side !== 'foes') continue;
        const p = allLocalCombatants.find((cp) => cp.instanceId === entry.refId);
        if (p && p.isWild) wildMap.set(p.instanceId, p);
      }
      if (localDefender?.isWild) {
        wildMap.set(localDefender.instanceId, localDefender);
      }
      if (localAttacker?.isWild) {
        wildMap.set(localAttacker.instanceId, localAttacker);
      }
    }

    const wildOpponents = Array.from(wildMap.values());
    const allWildDefeatedOrCaught =
      wildOpponents.length > 0 &&
      wildOpponents.every(
        (p) =>
          p.currentHp <= 0 || p.instanceId === lastCapturedWildInfo?.pokemonId,
      );
    const lastWildWasJustCaptured =
      wildOpponents.length === 0 && lastCapturedWildInfo !== null;

    if (allWildDefeatedOrCaught || lastWildWasJustCaptured) {
      const isBossOrAlphaWild =
        wildOpponents.some(
          (p) => p.isAlpha || p.specialWildTag === 'boss',
        ) || Boolean(lastCapturedWildInfo?.isBossOrAlpha);
      const ids = Array.from(
        new Set([
          ...wildOpponents.map((p) => p.instanceId),
          ...(lastCapturedWildInfo ? [lastCapturedWildInfo.pokemonId] : []),
        ]),
      ).sort();
      const key = `wild:${ids.join(',')}`;
      return {
        key,
        summary: buildBattleVictorySummary({
          encounterKind: 'wild',
          isBossOrAlphaWild,
          participantPokemonIds: participantList,
          participantRank,
          strongestOpponentRank: getHighestRank(wildOpponents),
          opponentCount: Math.max(1, ids.length),
          outcome: 'won',
          grantVictory: true,
        }),
        reasonLabel: lastCapturedWildInfo
          ? `${lastCapturedWildInfo.name} catturato!`
          : wildOpponents.length > 1
            ? `Tutti i ${wildOpponents.length} selvatici sconfitti`
            : `${wildOpponents[0]?.nickname ?? 'Selvatico'} sconfitto`,
      };
    }
  }

  return null;
}

export function computeAllyBenchCandidates(params: {
  allActiveIds: readonly string[];
  isLive: boolean;
  roomCombatants: readonly RoomCombatant[];
  team: readonly PokemonInstance[];
}): BenchCandidateItem[] {
  const { allActiveIds, isLive, roomCombatants, team } = params;
  const activeSet = new Set(allActiveIds);
  if (isLive) {
    return roomCombatants
      .filter(
        (c) =>
          c.ownerId !== 'wild' &&
          c.pokemon.currentHp > 0 &&
          !activeSet.has(c.refId),
      )
      .map((c) => ({
        refId: c.refId,
        pokemon: c.pokemon,
        ownerId: c.ownerId,
        label: `${c.pokemon.nickname} (${c.ownerName} · ${c.pokemon.currentHp} PS)`,
      }));
  }
  return team
    .filter((p) => p.currentHp > 0 && !activeSet.has(p.instanceId))
    .map((p) => ({
      refId: p.instanceId,
      pokemon: p,
      ownerId: 'local-player',
      label: `${p.nickname} (${p.currentHp} PS)`,
    }));
}

export function computeFoeBenchCandidates(params: {
  allActiveIds: readonly string[];
  isLive: boolean;
  roomCombatants: readonly RoomCombatant[];
  wildRoster: readonly PokemonInstance[];
  activeNpcRoster: readonly NpcTrainer[];
  activeNpcTrainerId?: string | null;
}): BenchCandidateItem[] {
  const {
    allActiveIds,
    isLive,
    roomCombatants,
    wildRoster,
    activeNpcRoster,
    activeNpcTrainerId,
  } = params;
  const activeSet = new Set(allActiveIds);
  if (isLive) {
    return roomCombatants
      .filter(
        (c) =>
          c.ownerId === 'wild' &&
          c.pokemon.currentHp > 0 &&
          !activeSet.has(c.refId),
      )
      .map((c) => {
        const npc = findNpcTrainerForPokemon(
          activeNpcRoster,
          c.pokemon.instanceId,
          activeNpcTrainerId,
        );
        const displayName = formatCombatantDisplayName(
          c.pokemon,
          Boolean(npc),
        );
        const ownerTag = npc ? npc.name : 'Selvatico';
        return {
          refId: c.refId,
          pokemon: c.pokemon,
          ownerId: 'wild',
          label: `${displayName} (${ownerTag} · ${c.pokemon.currentHp} PS)`,
        };
      });
  }
  const seen = new Set<string>();
  const list: BenchCandidateItem[] = [];
  for (const npc of activeNpcRoster) {
    for (const np of npc.team) {
      const liveMon =
        wildRoster.find((w) => w.instanceId === np.instanceId) ?? np;
      if (
        liveMon.currentHp > 0 &&
        !activeSet.has(liveMon.instanceId) &&
        !seen.has(liveMon.instanceId)
      ) {
        seen.add(liveMon.instanceId);
        list.push({
          refId: liveMon.instanceId,
          pokemon: liveMon,
          ownerId: 'wild',
          label: `${formatCombatantDisplayName(liveMon, true)} (${npc.name} · ${liveMon.currentHp} PS)`,
        });
      }
    }
  }
  for (const w of wildRoster) {
    if (
      w.currentHp > 0 &&
      !activeSet.has(w.instanceId) &&
      !seen.has(w.instanceId)
    ) {
      seen.add(w.instanceId);
      list.push({
        refId: w.instanceId,
        pokemon: w,
        ownerId: 'wild',
        label: `${formatCombatantDisplayName(w)} (Selvatico · ${w.currentHp} PS)`,
      });
    }
  }
  return list;
}

export function computeSelectedMoveFormulaPills(params: {
  selectedMove: MoveData | undefined;
  attacker: PokemonInstance | null;
  defender: PokemonInstance | null;
  attackerSpecies: PokemonSpecies | undefined;
  defenderSpecies: PokemonSpecies | undefined;
  attackerEffectiveDexterity?: number;
  defenderEffectiveDexterity?: number;
  attackerMaxHp?: number;
  attackerModifiers: StatModifiers;
  defenderModifiers: StatModifiers;
  weather: WeatherId;
  attackerTransform?: ActiveTransformation;
  defenderTransform?: ActiveTransformation;
  itemsMap: GameData['itemsMap'];
}): MoveFormulaPill[] {
  const {
    selectedMove,
    attacker,
    defender,
    attackerSpecies,
    defenderSpecies,
    attackerEffectiveDexterity,
    defenderEffectiveDexterity,
    attackerMaxHp,
    attackerModifiers,
    defenderModifiers,
    weather,
    attackerTransform,
    defenderTransform,
    itemsMap,
  } = params;
  if (!selectedMove || !attacker) return [];
  const pills: MoveFormulaPill[] = [];
  if (defender) {
    const special = resolveSpecialDamageFormula({
      move: selectedMove,
      attacker,
      defender,
      defenderSpecies,
    });
    if (special) {
      pills.push({
        kind: 'formula',
        text: `📐 Formula Speciale: ${special.labelIt}`,
      });
    }
    if (
      attackerEffectiveDexterity !== undefined &&
      defenderEffectiveDexterity !== undefined
    ) {
      const dynamic = resolveDynamicMoveBonus({
        move: selectedMove,
        attacker,
        defender,
        attackerSpecies,
        defenderSpecies,
        attackerDexterity: attackerEffectiveDexterity,
        defenderDexterity: defenderEffectiveDexterity,
        attackerModifiers,
        defenderModifiers,
        weather,
        itemsMap,
      });
      if (
        dynamic.bonusDice !== 0 ||
        dynamic.notes.length > 0 ||
        dynamic.knockOffDefenderItem
      ) {
        const desc =
          dynamic.notes.length > 0
            ? dynamic.notes.join(' • ')
            : `${dynamic.bonusDice > 0 ? `+${dynamic.bonusDice}` : dynamic.bonusDice} d6`;
        pills.push({
          kind: 'dynamic',
          text: `⚡ Bonus Dinamico: ${desc}`,
        });
      }
    }
  }
  const specialPost = resolveSpecialPostMoveEffects({
    move: selectedMove,
    attacker,
    defender: defender ?? undefined,
    attackerTypes: attackerSpecies?.types,
    defenderTypes: defenderSpecies?.types,
    attackerMaxHp,
    attackerTransform,
    defenderTransform,
  });
  if (specialPost.eventsIt.length > 0) {
    pills.push({
      kind: 'formula',
      text: `📐 Formula Speciale: ${specialPost.eventsIt[0]}`,
    });
  }
  return pills;
}
