import { checkEnvChallengeItemUseBlock } from '../../engine/environment';
import { formatLocalizedTime } from '../../i18n/locale';
import {
  applyRewardToTrainerAndTeam,
  applyVitaminToPokemon,
  type GroupRewardPayload,
} from '../../engine/items';
import {
  evolvePokemon,
  type RareCandyTargetAttribute,
} from '../../engine/leveling';
import {
  MAX_MANUAL_NEW_DAY_DAYS,
  addExtendedCheckContribution,
  advanceExtendedCheckRound,
  applyMedicineTreatment,
  applyPokemonCenterHeal,
  buildHatchedPokemonFromEgg,
  closeExtendedCheck,
  createExtendedCheck,
  createPokemonEgg,
  executeCraftingRecipe,
  executeManualNewDayTick,
  runPartyRest,
  type CreateExtendedCheckInput,
} from '../../engine/outOfCombat';
import { normalizeSceneClock } from '../../engine/sceneClock';
import { markSpeciesCaught, normalizeTrainer } from '../../engine/trainer';
import {
  addCaughtOrObtainedPokemonToLists,
  type CaughtPokemonDestination,
} from '../../services/roomHelpers/pcBoxLists';
import { PLAYER_BOUNDS } from '../../services/roomHelpers/shared';
import type {
  ExtendedCheckContribution,
  ExtendedCheckState,
  GroupRestMode,
  ItemData,
  ManualNewDayOptions,
  ManualNewDayReport,
  MoveData,
  PokemonEgg,
  PokemonInstance,
  PokemonSpecies,
} from '../../types';
import { useGameStore } from '../useGameStore';

export function applyLocalGroupReward(reward: GroupRewardPayload): void {
  useGameStore.setState((state) => {
    const prev = normalizeTrainer(state.trainer);
    const res = applyRewardToTrainerAndTeam(prev, state.team, reward);
    return {
      trainer: {
        ...normalizeTrainer(res.updatedTrainer),
        pcBox: state.box,
      },
      team: res.updatedTeam,
    };
  });
}

export function applyLocalPartyRest(
  speciesMap: Record<string, PokemonSpecies>,
  options?: { mode?: GroupRestMode; consumeFood?: boolean },
): { foodConsumed: number; summaryText: string } {
  const cur = useGameStore.getState();
  const res = runPartyRest(
    cur.trainer,
    cur.team,
    speciesMap,
    cur.defenseMode,
    options,
  );
  useGameStore.setState({
    trainer: {
      ...normalizeTrainer(res.updatedTrainer),
      pcBox: cur.box,
    },
    team: res.updatedTeam,
  });
  return {
    foodConsumed: res.foodConsumed,
    summaryText: res.summaryText,
  };
}

export function applyVitaminOnPokemon(payload: {
  pokemonId: string;
  item: ItemData;
  species: PokemonSpecies;
  allowMasterOverride?: boolean;
  consumeFromBag?: boolean;
  targetAttribute?: RareCandyTargetAttribute;
}): { ok: boolean; messageIt: string; updatedPokemon?: PokemonInstance } {
  const state = useGameStore.getState();
  const pokemon = state.team.find((p) => p.instanceId === payload.pokemonId);
  if (!pokemon) {
    return { ok: false, messageIt: 'Pokémon non trovato in squadra.' };
  }
  const res = applyVitaminToPokemon(
    normalizeTrainer(state.trainer),
    pokemon,
    payload.species,
    payload.item,
    state.defenseMode,
    {
      consumeFromBag: payload.consumeFromBag ?? true,
      allowMasterOverride: payload.allowMasterOverride ?? false,
      targetAttribute: payload.targetAttribute,
    },
  );
  if (!res.ok) {
    return { ok: false, messageIt: res.messageIt };
  }
  useGameStore.setState((prev) => ({
    trainer: {
      ...normalizeTrainer(res.updatedTrainer),
      pcBox: prev.box,
    },
    team: prev.team.map((p) =>
      p.instanceId === payload.pokemonId ? res.updatedPokemon : p,
    ),
    arena: {
      ...prev.arena,
      combatLog: [
        {
          id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          round: prev.arena.round,
          kind: 'info' as const,
          text: `💊 ${res.messageIt}`,
          timestamp: formatLocalizedTime(new Date(), {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        },
        ...(prev.arena.combatLog ?? []),
      ].slice(0, 40),
    },
  }));
  return {
    ok: true,
    messageIt: res.messageIt,
    updatedPokemon: res.updatedPokemon,
  };
}

export function evolveTeamPokemon(payload: {
  pokemonId: string;
  oldSpecies: PokemonSpecies;
  newSpecies: PokemonSpecies;
  tpCost?: number;
  freeRetrain?: boolean;
  keepNickname?: boolean;
  consumeHeldItem?: boolean;
  consumeInventoryItemId?: string | null;
}): { ok: boolean; messageIt: string; updatedPokemon?: PokemonInstance } {
  const state = useGameStore.getState();
  const pokemon = state.team.find((p) => p.instanceId === payload.pokemonId);
  if (!pokemon) {
    return { ok: false, messageIt: 'Pokémon non trovato in squadra.' };
  }
  const prevTrainer = normalizeTrainer(state.trainer);
  if (payload.consumeInventoryItemId) {
    const curCount =
      prevTrainer.inventory?.[payload.consumeInventoryItemId] ?? 0;
    if (!Number.isFinite(curCount) || curCount <= 0) {
      return {
        ok: false,
        messageIt: `Strumento evolutivo mancante nello Zaino (${payload.consumeInventoryItemId}).`,
      };
    }
  }
  const evo = evolvePokemon(
    pokemon,
    payload.oldSpecies,
    payload.newSpecies,
    state.defenseMode,
    {
      tpCost: payload.tpCost,
      freeRetrain: payload.freeRetrain,
      keepNickname: payload.keepNickname,
    },
  );
  if (!evo.ok) {
    return {
      ok: false,
      messageIt: evo.errorIt ?? 'Evoluzione non valida.',
    };
  }
  let nextPokemon: PokemonInstance = evo.updatedPokemon;
  const consumedHeldItem = Boolean(
    payload.consumeHeldItem && nextPokemon.heldItem,
  );
  if (consumedHeldItem) {
    nextPokemon = { ...nextPokemon, heldItem: undefined };
  }
  const nextInventory = { ...(prevTrainer.inventory ?? {}) };
  let consumedInventoryItem = false;
  if (payload.consumeInventoryItemId) {
    const curCount = nextInventory[payload.consumeInventoryItemId] ?? 0;
    if (Number.isFinite(curCount) && curCount >= 1) {
      consumedInventoryItem = true;
      if (curCount > 1) {
        nextInventory[payload.consumeInventoryItemId] = curCount - 1;
      } else {
        delete nextInventory[payload.consumeInventoryItemId];
      }
    }
  }
  const consumedParts: string[] = [];
  if (consumedHeldItem) {
    consumedParts.push('strumento tenuto consumato');
  }
  if (consumedInventoryItem && payload.consumeInventoryItemId) {
    consumedParts.push(
      `consumato ${payload.consumeInventoryItemId} dallo Zaino`,
    );
  }
  const consumedNote =
    consumedParts.length > 0 ? ` (${consumedParts.join(', ')})` : '';
  const messageIt = `${pokemon.nickname} si è evoluto in ${payload.newSpecies.name}!${consumedNote}`;
  const nextPokedex = markSpeciesCaught(
    prevTrainer.pokedex,
    payload.newSpecies.id,
  );
  useGameStore.setState((prev) => ({
    trainer: {
      ...(consumedInventoryItem
        ? {
            ...normalizeTrainer({
              ...prevTrainer,
              inventory: nextInventory,
            }),
            pcBox: prev.box,
          }
        : prev.trainer),
      pokedex: nextPokedex,
    },
    team: prev.team.map((p) =>
      p.instanceId === payload.pokemonId ? nextPokemon : p,
    ),
    arena: {
      ...prev.arena,
      combatLog: [
        {
          id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          round: prev.arena.round,
          kind: 'info' as const,
          text: `✨ ${messageIt}`,
          timestamp: formatLocalizedTime(new Date(), {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        },
        ...(prev.arena.combatLog ?? []),
      ].slice(0, 40),
    },
  }));
  return {
    ok: true,
    messageIt,
    updatedPokemon: nextPokemon,
  };
}

export function startLocalExtendedCheck(
  input: CreateExtendedCheckInput,
): ExtendedCheckState {
  const check = createExtendedCheck(input);
  useGameStore.setState({ extendedCheck: check });
  return check;
}

export function submitLocalExtendedCheckContribution(
  contribution: Omit<ExtendedCheckContribution, 'id' | 'round' | 'timestamp'> & {
    id?: string;
    round?: number;
    timestamp?: number;
  },
): ExtendedCheckState | null {
  const current = useGameStore.getState().extendedCheck;
  if (!current) return null;
  const next = addExtendedCheckContribution(current, contribution);
  useGameStore.setState({ extendedCheck: next });
  return next;
}

export function advanceLocalExtendedCheckRound(): ExtendedCheckState | null {
  const current = useGameStore.getState().extendedCheck;
  if (!current) return null;
  const next = advanceExtendedCheckRound(current);
  useGameStore.setState({ extendedCheck: next });
  return next;
}

export function closeLocalExtendedCheck(
  forcedStatus?: 'succeeded' | 'failed',
): ExtendedCheckState | null {
  const current = useGameStore.getState().extendedCheck;
  if (!current) return null;
  const next = closeExtendedCheck(current, forcedStatus);
  useGameStore.setState({ extendedCheck: next });
  return next;
}

export function runLocalManualNewDayTick(payload: {
  options: ManualNewDayOptions;
  speciesMap: Record<string, PokemonSpecies>;
  itemsMap?: Record<string, ItemData>;
  daycareIds?: string[];
}): ManualNewDayReport {
  const state = useGameStore.getState();
  const rawDays = payload.options.days;
  const safeDays =
    typeof rawDays === 'number' && Number.isFinite(rawDays)
      ? Math.max(0, Math.min(MAX_MANUAL_NEW_DAY_DAYS, Math.floor(rawDays)))
      : 0;
  const baseSceneClock = normalizeSceneClock(state.sceneClock);
  const res = executeManualNewDayTick({
    trainer: normalizeTrainer(state.trainer),
    team: state.team,
    pcBox: state.box,
    daycareIds: payload.daycareIds ?? [],
    speciesMap: payload.speciesMap,
    itemsMap: payload.itemsMap,
    defenseMode: state.defenseMode,
    options: { ...payload.options, days: safeDays },
  });
  useGameStore.setState({
    sceneClock: normalizeSceneClock({
      ...baseSceneClock,
      day: baseSceneClock.day + safeDays,
    }),
    trainer: { ...res.trainer, pcBox: res.pcBox },
    team: res.team,
    box: res.pcBox,
    lastNewDayReport: res.report,
  });
  return res.report;
}

export function applyLocalPokemonCenterHeal(options: {
  speciesMap: Record<string, PokemonSpecies>;
  includePcBox?: boolean;
  rechargeKeyStone?: boolean;
  allowMasterOverride?: boolean;
}): { healedCount: number; summaryIt: string; warningsIt: string[] } {
  const state = useGameStore.getState();
  const res = applyPokemonCenterHeal({
    trainer: normalizeTrainer(state.trainer),
    team: state.team,
    pcBox: state.box,
    speciesMap: options.speciesMap,
    defenseMode: state.defenseMode,
    includePcBox: options.includePcBox,
    rechargeKeyStone: options.rechargeKeyStone,
    allowMasterOverride: options.allowMasterOverride,
  });
  useGameStore.setState({
    trainer: { ...res.trainer, pcBox: res.pcBox },
    team: res.team,
    box: res.pcBox,
  });
  return {
    healedCount: res.healedCount,
    summaryIt: res.summaryIt,
    warningsIt: res.warningsIt ?? [],
  };
}

export function applyLocalMedicineTreatment(input: {
  pokemonId: string;
  targetMaxHp: number;
  successes: number;
  mode: 'lethal' | 'status' | 'hp';
  consumedItemId?: string;
  allowMasterOverride?: boolean;
  isReviveItem?: boolean;
  isFullReviveItem?: boolean;
}): { ok: boolean; summaryIt: string } {
  const state = useGameStore.getState();
  const target = state.team.find((p) => p.instanceId === input.pokemonId);
  if (!target) {
    return { ok: false, summaryIt: 'Pokémon non trovato in squadra.' };
  }
  if (state.arena.battleStatus === 'active' && Boolean(input.consumedItemId)) {
    const itemBlock = checkEnvChallengeItemUseBlock(
      state.arena.battlefield?.envChallenge,
      { masterOverride: Boolean(input.allowMasterOverride) },
    );
    if (itemBlock.blocked) {
      return {
        ok: false,
        summaryIt:
          itemBlock.blockedReason ??
          "Destinazione Finale: l'uso di Strumenti non è consentito in questo ambiente (usa Override Master per aggirare).",
      };
    }
  }
  const trainer = normalizeTrainer(state.trainer);
  const res = applyMedicineTreatment({
    targetPokemon: target,
    targetMaxHp: input.targetMaxHp,
    successes: input.successes,
    mode: input.mode,
    consumedItemId: input.consumedItemId,
    trainerInventory: trainer.inventory,
    allowMasterOverride: input.allowMasterOverride,
    ...(input.isReviveItem !== undefined
      ? { isReviveItem: input.isReviveItem }
      : {}),
    ...(input.isFullReviveItem !== undefined
      ? { isFullReviveItem: input.isFullReviveItem }
      : {}),
  });
  if (res.ok) {
    useGameStore.setState({
      team: state.team.map((p) =>
        p.instanceId === input.pokemonId ? res.updatedPokemon : p,
      ),
      trainer: {
        ...trainer,
        ...(res.updatedInventory ? { inventory: res.updatedInventory } : {}),
        pcBox: state.box,
      },
    });
  }
  return { ok: res.ok, summaryIt: res.summaryIt };
}

export function craftLocalRecipe(
  recipeId: string,
  craftingSuccesses?: number,
  allowMasterOverride?: boolean,
): { ok: boolean; summaryIt: string } {
  const state = useGameStore.getState();
  const res = executeCraftingRecipe({
    trainer: normalizeTrainer(state.trainer),
    recipeId,
    craftingSuccesses,
    allowMasterOverride,
  });
  if (res.ok) {
    useGameStore.setState({ trainer: { ...res.trainer, pcBox: state.box } });
  }
  return { ok: res.ok, summaryIt: res.summaryIt };
}

export function addLocalEgg(input: {
  speciesId?: string;
  label: string;
  totalDays?: number;
  notes?: string;
}): PokemonEgg & { ok: boolean; reason?: string } {
  const state = useGameStore.getState();
  const egg = createPokemonEgg(input);
  const trainer = normalizeTrainer(state.trainer);
  const currentEggs = trainer.eggs ?? [];
  if (currentEggs.length >= PLAYER_BOUNDS.eggs) {
    return {
      ...egg,
      ok: false,
      reason: `Limite massimo di uova raggiunto (${PLAYER_BOUNDS.eggs}).`,
    };
  }
  useGameStore.setState({
    trainer: {
      ...trainer,
      eggs: [...currentEggs, egg],
      pcBox: state.box,
    },
  });
  return { ...egg, ok: true };
}

export function hatchLocalEgg(
  eggId: string,
  species: PokemonSpecies,
  movesMap?: Record<string, MoveData>,
): {
  ok: boolean;
  reason?: string;
  destination?: CaughtPokemonDestination;
  hatchedPokemon?: PokemonInstance;
} {
  const state = useGameStore.getState();
  const trainer = normalizeTrainer(state.trainer);
  const egg = (trainer.eggs ?? []).find((e) => e.id === eggId);
  if (!egg) return { ok: false, reason: 'Uovo non trovato.' };
  const hatched = buildHatchedPokemonFromEgg(egg, species, {
    defenseMode: state.defenseMode,
    movesMap,
  });
  const listRes = addCaughtOrObtainedPokemonToLists(
    state.team,
    state.box,
    hatched,
  );
  if (listRes.ok === false) {
    return {
      ok: false,
      reason: listRes.reason ?? 'Squadra e Box PC pieni.',
    };
  }
  useGameStore.setState({
    team: listRes.team,
    box: listRes.pcBox,
    trainer: {
      ...trainer,
      eggs: (trainer.eggs ?? []).filter((e) => e.id !== eggId),
      pcBox: listRes.pcBox,
      pokedex: markSpeciesCaught(trainer.pokedex, species.id),
    },
  });
  return {
    ok: true,
    destination: listRes.destination,
    hatchedPokemon: hatched,
  };
}
