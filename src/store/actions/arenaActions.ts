import { resolveBallFetchEndOfBattle } from '../../engine/capture';
import { applyNonStackingStatChange } from '../../engine/combat';
import { cleanPokemonAfterBattle } from '../../engine/encounters';
import type { BatonPassPayload } from '../../engine/moveFormulas';
import { createDefaultTurnTracker } from '../../engine/turnTracker';
import { formatLocalizedTime } from '../../i18n/locale';
import {
  applyBatonPassSwitchInArena,
  applyMultiKoReplacementsInArena,
  applyMultiTargetCombatHitInArena,
  recordBallFetchInArena,
  resolveCombatHitResolutionState,
  resolveEndRoundCommitState,
  type CombatHitResolutionPayload,
  type CompleteBattleWithRewardsPayload,
  type DeployNpcReplacementPayload,
  type EndRoundCommitPayload,
  type MultiKoReplacementsPayload,
  type MultiTargetCombatHitPayload,
} from '../../services/roomHelpers/combat';
import {
  applyEntryAbilityPromptInArena,
  cleanPokemonOnSwitchOut,
  dismissEntryAbilityPromptInList,
  enqueueEntryAbilityPrompts as enqueueEntryAbilityPromptsHelper,
  type ApplyEntryAbilityOptions,
} from '../../services/roomHelpers/combatAbilities';
import {
  applySetPendingReactionsInArena,
  clearPendingReactionBatchInArena,
  resolvePendingReactionByIdInArena,
  type ResolvePendingReactionByIdInput,
} from '../../services/roomHelpers/combatReactions';
import {
  normalizeArenaState,
  normalizePendingEntryAbilities,
  normalizePokemonInstance,
  normalizeTurnTracker,
} from '../../services/roomHelpers/normalize';
import {
  applyBattleFormationInArena,
  type BattleFormationPayload,
} from '../../services/roomHelpers/scene';
import {
  PLAYER_BOUNDS,
  clampNonNegativeBoundedInt,
  createClearedBattlefield,
  sanitizeFiniteInt,
} from '../../services/roomHelpers/shared';
import type {
  ArenaState,
  CombatLogEntry,
  DetailedStatModifiers,
  PendingEntryAbilityPrompt,
  PendingReactionPrompt,
  PokemonInstance,
  StatModifiers,
  WeatherId,
} from '../../types';
import { useGameStore } from '../useGameStore';

export function setArenaAttacker(instanceId: string | null): void {
  useGameStore.setState((state) => {
    const prevId = state.arena.attackerId;
    const shouldCleanPrev = Boolean(prevId && prevId !== instanceId);
    const cleanIfOutgoing = (p: PokemonInstance) =>
      shouldCleanPrev && p.instanceId === prevId
        ? cleanPokemonOnSwitchOut(p)
        : p;
    return {
      ...(shouldCleanPrev
        ? {
            team: state.team.map(cleanIfOutgoing),
            wildRoster: state.wildRoster.map(cleanIfOutgoing),
            npcRoster: state.npcRoster.map((npc) => ({
              ...npc,
              team: npc.team.map(cleanIfOutgoing),
            })),
          }
        : {}),
      arena: {
        ...state.arena,
        ...(instanceId !== null ? { battleStatus: 'active' as const } : {}),
        attackerId: instanceId,
        attackerModifiers: {},
        attackerModifierChannels: {},
        attackerActionNumber: 1,
      },
    };
  });
}

export function setArenaDefender(instanceId: string | null): void {
  useGameStore.setState((state) => {
    const prevId = state.arena.defenderId;
    const shouldCleanPrev = Boolean(prevId && prevId !== instanceId);
    const cleanIfOutgoing = (p: PokemonInstance) =>
      shouldCleanPrev && p.instanceId === prevId
        ? cleanPokemonOnSwitchOut(p)
        : p;
    return {
      ...(shouldCleanPrev
        ? {
            team: state.team.map(cleanIfOutgoing),
            wildRoster: state.wildRoster.map(cleanIfOutgoing),
            npcRoster: state.npcRoster.map((npc) => ({
              ...npc,
              team: npc.team.map(cleanIfOutgoing),
            })),
          }
        : {}),
      arena: {
        ...state.arena,
        ...(instanceId !== null ? { battleStatus: 'active' as const } : {}),
        defenderId: instanceId,
        defenderModifiers: {},
        defenderModifierChannels: {},
        defenderActionNumber: 1,
      },
    };
  });
}

export function applyArenaMoveStatChange(
  side: 'attacker' | 'defender',
  key: keyof StatModifiers,
  delta: number,
): {
  changed: boolean;
  netValue: number;
  buff: number;
  debuff: number;
} {
  const state = useGameStore.getState();
  const modKey =
    side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
  const chanKey =
    side === 'attacker'
      ? 'attackerModifierChannels'
      : 'defenderModifierChannels';
  const fallbackNet = state.arena[modKey][key] ?? 0;
  const result = applyNonStackingStatChange(
    state.arena[chanKey],
    key,
    delta,
    fallbackNet,
  );
  const nextChannels: DetailedStatModifiers = result.next;
  useGameStore.setState((s) => ({
    arena: {
      ...s.arena,
      [modKey]: {
        ...s.arena[modKey],
        [key]: result.netValue,
      },
      [chanKey]: nextChannels,
    },
  }));
  return {
    changed: result.changed,
    netValue: result.netValue,
    buff: result.buff,
    debuff: result.debuff,
  };
}

export function setArenaPendingReactions(
  prompts: readonly PendingReactionPrompt[],
  logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string },
): void {
  useGameStore.setState((state) => ({
    arena: applySetPendingReactionsInArena(
      state.arena,
      prompts,
      logEntry,
      Date.now(),
    ),
  }));
}

export function resolveArenaPendingReactionById(
  resolution: ResolvePendingReactionByIdInput,
): {
  updated: boolean;
  prompt: PendingReactionPrompt | null;
  actionIncremented: boolean;
} {
  const res = resolvePendingReactionByIdInArena({
    arena: useGameStore.getState().arena,
    resolution,
    now: Date.now(),
  });
  if (res.updated) {
    useGameStore.setState({ arena: res.nextArena });
  }
  return {
    updated: res.updated,
    prompt: res.prompt,
    actionIncremented: res.actionIncremented,
  };
}

export function clearArenaPendingReactions(
  batchId?: string,
  logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string },
): void {
  useGameStore.setState((state) => ({
    arena: clearPendingReactionBatchInArena(
      state.arena,
      batchId,
      logEntry,
      Date.now(),
    ),
  }));
}

export function setArenaBattleFormation(payload: BattleFormationPayload): void {
  useGameStore.setState((state) => ({
    arena: applyBattleFormationInArena(state.arena, payload, Date.now()),
  }));
}

export function commitMultiTargetCombatHit(
  payload: MultiTargetCombatHitPayload,
): void {
  useGameStore.setState((state) => {
    const findExisting = (refId: string): PokemonInstance | undefined =>
      state.team.find((p) => p.instanceId === refId) ??
      state.wildRoster.find((p) => p.instanceId === refId) ??
      state.npcRoster
        .flatMap((npc) => npc.team)
        .find((p) => p.instanceId === refId);

    const res = applyMultiTargetCombatHitInArena({
      arena: state.arena,
      payload,
      existingAttacker: findExisting(payload.attackerRefId),
      now: Date.now(),
    });

    const byId = new Map<string, PokemonInstance>();
    if (res.updatedAttacker) {
      byId.set(res.updatedAttacker.instanceId, res.updatedAttacker);
    }
    for (const target of res.updatedTargets) {
      byId.set(target.instanceId, target);
    }

    if (byId.size === 0) {
      return { arena: res.nextArena };
    }

    return {
      arena: res.nextArena,
      team: state.team.map((p) => byId.get(p.instanceId) ?? p),
      wildRoster: state.wildRoster.map((p) => byId.get(p.instanceId) ?? p),
      npcRoster: state.npcRoster.map((npc) => ({
        ...npc,
        team: npc.team.map((p) => byId.get(p.instanceId) ?? p),
      })),
    };
  });
}

export function deployMultiKoReplacements(
  payload: MultiKoReplacementsPayload,
): void {
  useGameStore.setState((state) => {
    const res = applyMultiKoReplacementsInArena(state.arena, payload);
    const byId = new Map<string, PokemonInstance>();
    for (const mon of res.updatedPokemons) {
      byId.set(mon.instanceId, mon);
    }
    if (byId.size === 0) {
      return { arena: res.nextArena };
    }
    return {
      arena: res.nextArena,
      team: state.team.map((p) => byId.get(p.instanceId) ?? p),
      wildRoster: state.wildRoster.map((p) => byId.get(p.instanceId) ?? p),
      npcRoster: state.npcRoster.map((npc) => ({
        ...npc,
        team: npc.team.map((p) => byId.get(p.instanceId) ?? p),
      })),
    };
  });
}

export function commitCombatHitResolution(
  payload: CombatHitResolutionPayload,
): { defenderEmergencyPivotPokemonId?: string } {
  let defenderEmergencyPivotPokemonId: string | undefined;
  useGameStore.setState((state) => {
    const resolved = resolveCombatHitResolutionState({
      arena: state.arena,
      weather: state.weather,
      payload,
    });
    defenderEmergencyPivotPokemonId = resolved.defenderEmergencyPivotPokemonId;

    const updatedList: PokemonInstance[] = [
      ...(resolved.attackerPokemon ? [resolved.attackerPokemon] : []),
      ...(resolved.defenderPokemon ? [resolved.defenderPokemon] : []),
      ...(payload.extraUpdatedPokemons ?? []),
    ];
    const byId = new Map(
      updatedList.map((p) => [p.instanceId, normalizePokemonInstance(p)]),
    );
    const faintedIds = new Set(
      updatedList.filter((p) => p.currentHp <= 0).map((p) => p.instanceId),
    );
    const applyIfMatched = (p: PokemonInstance): PokemonInstance => {
      const candidate = byId.get(p.instanceId) ?? p;
      if (
        faintedIds.size > 0 &&
        candidate.batonPassBoostLockRecipientId &&
        faintedIds.has(candidate.batonPassBoostLockRecipientId)
      ) {
        const unlocked: PokemonInstance = { ...candidate };
        delete unlocked.batonPassBoostLockRecipientId;
        return unlocked;
      }
      return candidate;
    };

    const nextTeam = state.team.map(applyIfMatched);
    const nextWildRoster = state.wildRoster.map(applyIfMatched);
    const nextNpcRoster = state.npcRoster.map((npc) => ({
      ...npc,
      team: npc.team.map(applyIfMatched),
    }));

    return {
      team: nextTeam,
      wildRoster: nextWildRoster,
      npcRoster: nextNpcRoster,
      ...(payload.weather !== undefined ||
      resolved.nextWeather !== state.weather
        ? { weather: resolved.nextWeather }
        : {}),
      arena: resolved.nextArena,
    };
  });
  return defenderEmergencyPivotPokemonId
    ? { defenderEmergencyPivotPokemonId }
    : {};
}

export function commitLocalEndRound(
  payload: EndRoundCommitPayload,
): { nextArena: ArenaState; nextWeather: WeatherId } {
  let result: { nextArena: ArenaState; nextWeather: WeatherId } = {
    nextArena: useGameStore.getState().arena,
    nextWeather: useGameStore.getState().weather,
  };
  useGameStore.setState((state) => {
    const resolved = resolveEndRoundCommitState({
      arena: state.arena,
      weather: state.weather,
      payload,
    });
    result = resolved;

    const byId = new Map(
      (payload.updatedPokemons ?? []).map((p) => [
        p.instanceId,
        normalizePokemonInstance(p),
      ]),
    );
    const applyIfMatched = (p: PokemonInstance): PokemonInstance =>
      byId.get(p.instanceId) ?? p;

    const nextTeam =
      byId.size > 0 ? state.team.map(applyIfMatched) : state.team;
    const nextWildRoster =
      byId.size > 0 ? state.wildRoster.map(applyIfMatched) : state.wildRoster;
    const nextNpcRoster =
      byId.size > 0
        ? state.npcRoster.map((npc) => ({
            ...npc,
            team: npc.team.map(applyIfMatched),
          }))
        : state.npcRoster;

    return {
      team: nextTeam,
      wildRoster: nextWildRoster,
      npcRoster: nextNpcRoster,
      ...(payload.weather !== undefined ||
      resolved.nextWeather !== state.weather
        ? { weather: resolved.nextWeather }
        : {}),
      arena: resolved.nextArena,
    };
  });
  return result;
}

export function enqueueEntryAbilityPrompts(
  prompts: PendingEntryAbilityPrompt | readonly PendingEntryAbilityPrompt[],
): void {
  useGameStore.setState((state) => ({
    arena: {
      ...state.arena,
      pendingEntryAbilities: enqueueEntryAbilityPromptsHelper(
        state.arena.pendingEntryAbilities,
        prompts,
      ),
    },
  }));
}

export function dismissEntryAbilityPrompt(promptId: string): void {
  useGameStore.setState((state) => ({
    arena: {
      ...state.arena,
      pendingEntryAbilities: dismissEntryAbilityPromptInList(
        state.arena.pendingEntryAbilities,
        promptId,
      ),
    },
  }));
}

export function applyEntryAbilityPrompt(
  promptId: string,
  options?: ApplyEntryAbilityOptions,
): boolean {
  let didApply = false;
  useGameStore.setState((state) => {
    const prompt = (state.arena.pendingEntryAbilities ?? []).find(
      (p) => p.id === promptId,
    );
    const resolvedOptions: ApplyEntryAbilityOptions = { ...(options ?? {}) };
    if (prompt) {
      const allPool = [
        ...state.team,
        ...state.wildRoster,
        ...state.npcRoster.flatMap((n) => n.team),
      ];
      const isActorAttacker =
        prompt.side === 'attacker' || prompt.side === 'player';
      const actorId = isActorAttacker
        ? state.arena.attackerId
        : state.arena.defenderId;
      const targetId = isActorAttacker
        ? state.arena.defenderId
        : state.arena.attackerId;
      if (!resolvedOptions.actorPokemon && actorId) {
        const actor = allPool.find((p) => p.instanceId === actorId);
        if (actor) resolvedOptions.actorPokemon = actor;
      }
      if (!resolvedOptions.opponentPokemon && targetId) {
        const opp = allPool.find((p) => p.instanceId === targetId);
        if (opp) resolvedOptions.opponentPokemon = opp;
      }
      if (
        prompt.effectKind === 'intimidate' &&
        resolvedOptions.isTargetImmuneToIntimidate === undefined &&
        resolvedOptions.defenderAbilityIds === undefined &&
        resolvedOptions.opponentPokemon
      ) {
        resolvedOptions.defenderAbilityIds = [
          resolvedOptions.opponentPokemon.volatileAbilityId ||
            resolvedOptions.opponentPokemon.abilityId,
        ];
      }
    }
    const res = applyEntryAbilityPromptInArena({
      arena: state.arena,
      weather: state.weather,
      promptId,
      options: resolvedOptions,
    });
    didApply = res.applied;
    if (!res.applied) return {};

    const updatedList: PokemonInstance[] = [];
    if (
      res.updatedActorPokemon &&
      res.updatedActorPokemon !== resolvedOptions.actorPokemon
    ) {
      updatedList.push(res.updatedActorPokemon);
    }
    if (
      res.updatedOpponentPokemon &&
      res.updatedOpponentPokemon !== resolvedOptions.opponentPokemon
    ) {
      updatedList.push(res.updatedOpponentPokemon);
    }
    if (updatedList.length === 0) {
      return {
        weather: res.nextWeather,
        arena: res.nextArena,
      };
    }
    const byId = new Map(
      updatedList.map((p) => [p.instanceId, normalizePokemonInstance(p)]),
    );
    const applyIfMatched = (p: PokemonInstance) => byId.get(p.instanceId) ?? p;

    return {
      team: state.team.map(applyIfMatched),
      wildRoster: state.wildRoster.map(applyIfMatched),
      npcRoster: state.npcRoster.map((npc) => ({
        ...npc,
        team: npc.team.map(applyIfMatched),
      })),
      weather: res.nextWeather,
      arena: res.nextArena,
    };
  });
  return didApply;
}

export function deployNpcReplacement(
  payload: DeployNpcReplacementPayload,
): { ok: boolean; reason?: string } {
  const state = useGameStore.getState();
  const npcTrainer = state.npcRoster.find((n) => n.id === payload.npcTrainerId);
  if (!npcTrainer) {
    return { ok: false, reason: 'Allenatore PNG non trovato.' };
  }
  const member = npcTrainer.team.find(
    (p) => p.instanceId === payload.nextPokemonId,
  );
  if (!member) {
    return {
      ok: false,
      reason: 'Pokémon non trovato nella squadra dell’Allenatore PNG.',
    };
  }

  const nextPokemon = normalizePokemonInstance(
    payload.updatedNextPokemon ?? cleanPokemonAfterBattle(member),
  );

  useGameStore.setState((prev) => {
    const outgoingId = payload.replacedCombatantRefId;
    const applyIfMatched = (p: PokemonInstance) => {
      if (p.instanceId === nextPokemon.instanceId) return nextPokemon;
      if (outgoingId && p.instanceId === outgoingId) {
        return cleanPokemonOnSwitchOut(p);
      }
      return p;
    };

    const nextTeam = prev.team.map(applyIfMatched);
    const nextWildRoster = prev.wildRoster.map(applyIfMatched);
    const nextNpcRoster = prev.npcRoster.map((npc) => ({
      ...npc,
      team: npc.team.map(applyIfMatched),
    }));

    const baseArena: ArenaState = {
      ...prev.arena,
      ...(payload.arenaPatch ?? {}),
      activeNpcTrainerId: payload.npcTrainerId,
      ...(payload.slot === 'attacker'
        ? {
            attackerId: nextPokemon.instanceId,
            attackerModifiers: {},
            attackerModifierChannels: {},
            attackerActionNumber: 1,
          }
        : {
            defenderId: nextPokemon.instanceId,
            defenderModifiers: {},
            defenderModifierChannels: {},
            defenderActionNumber: 1,
          }),
    };

    let nextTracker = normalizeTurnTracker(
      baseArena.turnTracker,
      baseArena.round,
    );
    if (nextTracker.active || payload.newTurnEntry) {
      const entries = [...nextTracker.entries];
      const replaceIdx = payload.replacedCombatantRefId
        ? entries.findIndex((e) => e.refId === payload.replacedCombatantRefId)
        : -1;
      if (payload.newTurnEntry) {
        if (replaceIdx >= 0) {
          entries[replaceIdx] = payload.newTurnEntry;
          if (nextTracker.activeTurnRefId === payload.replacedCombatantRefId) {
            nextTracker = {
              ...nextTracker,
              activeTurnRefId: payload.newTurnEntry.refId,
            };
          }
        } else {
          const existingIdx = entries.findIndex(
            (e) => e.refId === payload.newTurnEntry!.refId,
          );
          if (existingIdx >= 0) {
            entries[existingIdx] = payload.newTurnEntry;
          } else {
            entries.push(payload.newTurnEntry);
          }
        }
        nextTracker = { ...nextTracker, entries };
      } else if (replaceIdx >= 0) {
        const existingEntry = entries[replaceIdx];
        if (existingEntry) {
          entries[replaceIdx] = {
            ...existingEntry,
            refId: nextPokemon.instanceId,
            displayName: nextPokemon.nickname,
            entityKind: 'pokemon',
          };
          nextTracker = {
            ...nextTracker,
            entries,
            activeTurnRefId:
              nextTracker.activeTurnRefId === payload.replacedCombatantRefId
                ? nextPokemon.instanceId
                : nextTracker.activeTurnRefId,
          };
        }
      }
    }

    const nextQueue = payload.entryAbilityPrompt
      ? enqueueEntryAbilityPromptsHelper(
          baseArena.pendingEntryAbilities,
          payload.entryAbilityPrompt,
        )
      : normalizePendingEntryAbilities(baseArena.pendingEntryAbilities);

    const defaultLog: CombatLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: formatLocalizedTime(new Date(), {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      round: baseArena.round,
      kind: 'info',
      text: `🔄 ${npcTrainer.name} manda in campo ${nextPokemon.nickname}!`,
    };
    const incomingLogs =
      payload.logEntries && payload.logEntries.length > 0
        ? payload.logEntries
        : [defaultLog];

    return {
      team: nextTeam,
      wildRoster: nextWildRoster,
      npcRoster: nextNpcRoster,
      arena: normalizeArenaState({
        ...baseArena,
        battleStatus: 'active',
        turnTracker: nextTracker,
        pendingEntryAbilities: nextQueue,
        combatLog: [...incomingLogs, ...(baseArena.combatLog ?? [])].slice(
          0,
          40,
        ),
      }),
    };
  });

  return { ok: true };
}

export function completeBattleWithRewards(
  payload: CompleteBattleWithRewardsPayload,
): void {
  useGameStore.setState((state) => {
    const moneyDelta = sanitizeFiniteInt(payload.moneyDelta);
    const tpDelta = sanitizeFiniteInt(payload.trainingPointsDelta);
    const hasExplicitParticipants = Array.isArray(
      payload.participantPokemonIds,
    );
    const participantSet = new Set(
      (payload.participantPokemonIds ?? []).filter(Boolean),
    );

    const nextTeam = state.team.map((pkmn) => {
      let updated = pkmn;
      if (
        payload.grantRewards &&
        tpDelta !== 0 &&
        (!hasExplicitParticipants || participantSet.has(pkmn.instanceId))
      ) {
        updated = {
          ...updated,
          trainingPoints: Math.max(
            0,
            sanitizeFiniteInt(updated.trainingPoints) + tpDelta,
          ),
        };
      }
      if (payload.cleanArena) {
        updated = cleanPokemonAfterBattle(updated);
      }
      return updated;
    });

    const ballFetchRes = resolveBallFetchEndOfBattle({
      team: nextTeam.map((pokemon) => ({ pokemon })),
    });

    let nextTrainer =
      payload.grantRewards && moneyDelta !== 0
        ? {
            ...state.trainer,
            money: clampNonNegativeBoundedInt(
              sanitizeFiniteInt(state.trainer.money) + moneyDelta,
              PLAYER_BOUNDS.money,
            ),
          }
        : state.trainer;

    if (ballFetchRes.triggered) {
      const nextInventory: Record<string, number> = {
        ...(nextTrainer.inventory ?? {}),
      };
      for (const find of ballFetchRes.finds) {
        if (
          find.ballId in nextInventory ||
          Object.keys(nextInventory).length < PLAYER_BOUNDS.inventory
        ) {
          const currentCount = Math.max(
            0,
            sanitizeFiniteInt(nextInventory[find.ballId]),
          );
          nextInventory[find.ballId] = currentCount + 1;
        }
      }
      nextTrainer = {
        ...nextTrainer,
        inventory: nextInventory,
      };
    }

    const nextWildRoster = payload.cleanArena
      ? state.wildRoster.map(cleanPokemonAfterBattle)
      : state.wildRoster;
    const nextNpcRoster = payload.cleanArena
      ? state.npcRoster.map((npc) => ({
          ...npc,
          team: npc.team.map(cleanPokemonAfterBattle),
        }))
      : state.npcRoster;

    let nextArena = state.arena;
    let nextWeather = state.weather;
    if (payload.cleanArena) {
      nextWeather = 'none';
      nextArena = {
        ...nextArena,
        battleStatus: 'idle',
        attackerId: null,
        defenderId: null,
        round: 1,
        attackerActionNumber: 1,
        defenderActionNumber: 1,
        attackerModifiers: {},
        defenderModifiers: {},
        attackerModifierChannels: {},
        defenderModifierChannels: {},
        modifiersByRefId: {},
        modifierChannelsByRefId: {},
        battlefield: createClearedBattlefield(),
        turnTracker: createDefaultTurnTracker(1),
        pendingReaction: null,
        pendingReactions: [],
        pendingEntryAbilities: [],
        activeNpcTrainerId: null,
      };
    }

    const rewardParts: string[] = [];
    if (payload.grantRewards) {
      if (moneyDelta !== 0) {
        rewardParts.push(`₽${moneyDelta > 0 ? `+${moneyDelta}` : moneyDelta}`);
      }
      if (tpDelta !== 0) {
        rewardParts.push(`${tpDelta > 0 ? `+${tpDelta}` : tpDelta} PA`);
      }
      if (payload.grantVictory) rewardParts.push('+1 Vittoria');
    }
    const summaryText =
      payload.logMessage?.trim() ||
      `🏁 Fine lotta${rewardParts.length > 0 ? ` — Ricompense: ${rewardParts.join(', ')}` : ''}${payload.cleanArena ? ' (Arena ripulita)' : ''}.`;
    const logEntry: CombatLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: formatLocalizedTime(new Date(), {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      round: nextArena.round,
      kind: 'round',
      text: summaryText,
    };

    const ballFetchLogs: CombatLogEntry[] = ballFetchRes.notesIt.map((note, idx) => ({
      id: `log-${Date.now()}-bf-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: logEntry.timestamp,
      round: nextArena.round,
      kind: 'info',
      text: `🎾 ${note}`,
    }));

    return {
      trainer: nextTrainer,
      team: nextTeam,
      wildRoster: nextWildRoster,
      npcRoster: nextNpcRoster,
      weather: nextWeather,
      arena: {
        ...nextArena,
        combatLog: [...ballFetchLogs, logEntry, ...(nextArena.combatLog ?? [])].slice(
          0,
          40,
        ),
      },
    };
  });
}

export function applyLocalBatonPassSwitch(payload: {
  side: 'attacker' | 'defender';
  outgoingPokemonId: string;
  incomingPokemonId: string;
  incomingRefId: string;
  batonPassPayload?: BatonPassPayload;
}): boolean {
  const state = useGameStore.getState();
  const findPoke = (id: string) =>
    state.team.find((p) => p.instanceId === id) ??
    state.wildRoster.find((p) => p.instanceId === id) ??
    state.npcRoster.flatMap((npc) => npc.team).find((p) => p.instanceId === id);
  const outgoing = findPoke(payload.outgoingPokemonId);
  const incoming = findPoke(payload.incomingPokemonId);
  if (!outgoing || !incoming) return false;
  const res = applyBatonPassSwitchInArena({
    arena: state.arena,
    side: payload.side,
    outgoingPokemon: outgoing,
    incomingPokemon: incoming,
    incomingRefId: payload.incomingRefId,
    batonPassPayload: payload.batonPassPayload,
  });
  const replaceInList = (list: PokemonInstance[]) =>
    list.map((p) =>
      p.instanceId === res.updatedOutgoing.instanceId
        ? res.updatedOutgoing
        : p.instanceId === res.updatedIncoming.instanceId
          ? res.updatedIncoming
          : p,
    );
  useGameStore.setState({
    arena: res.nextArena,
    team: replaceInList(state.team),
    wildRoster: replaceInList(state.wildRoster),
    npcRoster: state.npcRoster.map((npc) => ({
      ...npc,
      team: replaceInList(npc.team),
    })),
  });
  return true;
}

export function recordLocalBallFetch(refId: string): void {
  useGameStore.setState((state) => ({
    arena: recordBallFetchInArena(state.arena, refId),
  }));
}
