import {
  checkStatusImmunityByAbility,
  hasAbility,
  lockStanceForRound,
  resolveStanceChangeBeforeMove,
  type AbilityFieldContext,
} from './abilities';
import { applyNonStackingStatChange } from './combat';
import {
  checkDestinyKnotReflection,
  tryTriggerMentalHerb,
  tryTriggerReactiveSwitchItem,
  tryTriggerThroatSpray,
  tryTriggerWhiteHerb,
} from './heldItems';
import { inflictStatus } from './statuses';
import type {
  ActiveTransformation,
  DetailedStatModifiers,
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  StatModifiers,
  TerrainId,
  WeatherId,
} from '../types';

export interface PreMoveStancePipelineInput {
  attacker: PokemonInstance;
  move: Pick<MoveData, 'id' | 'nameIt' | 'category'>;
  currentRound: number;
  masterOverride?: boolean;
}

export interface PreMoveStancePipelineResult {
  updatedAttacker: PokemonInstance;
  changed: boolean;
  allowed: boolean;
  mismatched: boolean;
  overriddenByMaster: boolean;
  notes: string[];
  warningIt?: string;
}

/**
 * Corebook v3.0 ITA [p. 552]:
 * Shared pure pre-move Accendilotta (Stance Change) orchestration used by both
 * Local Arena and Live Room. Locks the chosen forme at the start of the round
 * and emits soft warnings (respecting Master override) on mid-round mismatch.
 */
export function resolvePreMoveStancePipeline(
  input: PreMoveStancePipelineInput,
): PreMoveStancePipelineResult {
  const { attacker, move, currentRound, masterOverride } = input;
  if (
    hasAbility(attacker, 'accendilotta', 'stance-change') &&
    attacker.stanceLockedRound !== currentRound
  ) {
    const locked = lockStanceForRound(
      attacker,
      move.category !== 'Support',
      currentRound,
    );
    return {
      updatedAttacker: locked.updatedPokemon,
      changed: locked.updatedPokemon !== attacker,
      allowed: true,
      mismatched: false,
      overriddenByMaster: false,
      notes: locked.logText ? [locked.logText] : [],
    };
  }

  const stance = resolveStanceChangeBeforeMove(attacker, move, {
    currentRound,
    masterOverride,
  });
  const updatedAttacker = stance.changed
    ? {
        ...attacker,
        bladeFormeActive: stance.nextBladeFormeActive,
      }
    : attacker;
  const note = stance.warningIt ?? stance.logText;
  return {
    updatedAttacker,
    changed: stance.changed,
    allowed: stance.allowed,
    mismatched: Boolean(stance.mismatched),
    overriddenByMaster: Boolean(stance.overriddenByMaster),
    notes: note ? [note] : [],
    ...(stance.warningIt ? { warningIt: stance.warningIt } : {}),
  };
}

function clearNegativeStatChannels(
  modifiers: StatModifiers,
  channels: DetailedStatModifiers,
  clearedKeys: readonly (keyof StatModifiers)[],
): {
  modifiers: StatModifiers;
  channels: DetailedStatModifiers;
} {
  if (clearedKeys.length === 0) {
    return { modifiers, channels };
  }
  const nextModifiers: StatModifiers = { ...modifiers };
  const nextChannels: DetailedStatModifiers = { ...channels };
  for (const key of clearedKeys) {
    const existing = nextChannels[key];
    const keptBuff = Math.max(0, existing?.buff ?? 0);
    nextChannels[key] = { buff: keptBuff, debuff: 0 };
    nextModifiers[key] = keptBuff;
  }
  return { modifiers: nextModifiers, channels: nextChannels };
}

export interface ApplyDestinyKnotReflectionInput {
  attacker: PokemonInstance;
  defender: PokemonInstance;
  attackerSpecies?: PokemonSpecies | null;
  attackerTransform?: ActiveTransformation | null;
  weather?: WeatherId;
  terrain?: TerrainId;
  itemsMap?: Record<string, ItemData>;
  attackerFieldContext?: AbilityFieldContext;
  masterOverride?: boolean;
  logText?: string | null;
}

export interface ApplyDestinyKnotReflectionResult {
  updatedAttacker: PokemonInstance;
  reflected: boolean;
  attempted: boolean;
  blocked: boolean;
  noteIt?: string;
}

/**
 * Corebook v3.0 ITA [p. 132]:
 * Shared Destincomune (Destiny Knot) Infatuation reflection helper.
 * Applies Infatuation to the attacker with `isSelfInflicted: false`, respects
 * attacker immunities when `attackerSpecies` is provided (with ability fallback
 * otherwise), and prevents reflection loops if the attacker is already infatuated.
 */
export function applyDestinyKnotReflectionToAttacker(
  input: ApplyDestinyKnotReflectionInput,
): ApplyDestinyKnotReflectionResult {
  const {
    attacker,
    defender,
    attackerSpecies,
    attackerTransform,
    weather,
    terrain,
    itemsMap,
    attackerFieldContext,
    masterOverride,
    logText,
  } = input;

  if (attacker.currentHp <= 0) {
    return {
      updatedAttacker: attacker,
      reflected: false,
      attempted: false,
      blocked: false,
    };
  }

  const attackerAlreadyInfatuated = Boolean(
    attacker.isInfatuated ||
      (attacker.statuses ?? []).some((s) => s.id === 'infatuation'),
  );
  if (attackerAlreadyInfatuated) {
    return {
      updatedAttacker: attacker,
      reflected: false,
      attempted: false,
      blocked: false,
    };
  }

  const defaultReflectionNote =
    logText ||
    `Destincomune (${defender.nickname}): l'Infatuazione si riflette anche su ${attacker.nickname}!`;

  if (attackerSpecies) {
    const reflectRes = inflictStatus(attacker, attackerSpecies, 'infatuation', {
      terrain,
      weather,
      activeTransform: attackerTransform ?? undefined,
      attackerAbility: defender,
      sourcePokemon: defender,
      itemsMap,
      fieldContext: attackerFieldContext,
      isSelfInflicted: false,
      masterOverride,
    });
    if (reflectRes.applied) {
      return {
        updatedAttacker: reflectRes.updatedPokemon,
        reflected: true,
        attempted: true,
        blocked: false,
        noteIt: reflectRes.warningIt
          ? `${defaultReflectionNote} ${reflectRes.warningIt}`
          : defaultReflectionNote,
      };
    }
    if (reflectRes.blockedReason) {
      return {
        updatedAttacker: attacker,
        reflected: false,
        attempted: true,
        blocked: true,
        noteIt: `Destincomune (${defender.nickname}): ${reflectRes.blockedReason}`,
      };
    }
    return {
      updatedAttacker: attacker,
      reflected: false,
      attempted: true,
      blocked: false,
    };
  }

  const imm = checkStatusImmunityByAbility(attacker, 'infatuation', {
    attackerAbility: defender,
    weather,
    fieldContext: attackerFieldContext,
  });
  if (!imm.immune || masterOverride) {
    const hasInfStatus = (attacker.statuses ?? []).some(
      (s) => s.id === 'infatuation',
    );
    const updatedAttacker: PokemonInstance = {
      ...attacker,
      isInfatuated: true,
      statuses: hasInfStatus
        ? attacker.statuses
        : [
            ...(attacker.statuses ?? []),
            {
              id: 'infatuation',
              roundsElapsed: 0,
              treatmentSuccesses: 0,
            },
          ],
    };
    const overrideSuffix =
      imm.immune && masterOverride
        ? ` ⚠️ Override Master: ${attacker.nickname} è normalmente immune all'Infatuazione.`
        : '';
    return {
      updatedAttacker,
      reflected: true,
      attempted: true,
      blocked: false,
      noteIt: `${defaultReflectionNote}${overrideSuffix}`,
    };
  }

  return {
    updatedAttacker: attacker,
    reflected: false,
    attempted: true,
    blocked: true,
    noteIt: `Destincomune (${defender.nickname}): ${attacker.nickname} è immune all'Infatuazione.`,
  };
}

export interface ReactiveSwitchPipelineInfo {
  triggered: boolean;
  kind: 'red-card' | 'eject-button' | null;
  switchTarget: 'attacker' | 'defender' | null;
  logText: string | null;
}

export interface PostHitHeldItemPipelineInput {
  attacker?: PokemonInstance;
  defender?: PokemonInstance;
  attackerSpecies?: PokemonSpecies;
  move?: Pick<MoveData, 'id' | 'nameIt' | 'isSound'>;
  damageTaken?: number;
  attackNegated?: boolean;
  currentRound: number;
  defenderWasInfatuatedBefore?: boolean;
  attackerModifiers?: StatModifiers;
  attackerChannels?: DetailedStatModifiers;
  defenderModifiers?: StatModifiers;
  defenderChannels?: DetailedStatModifiers;
  weather?: WeatherId;
  terrain?: TerrainId;
  attackerTransform?: ActiveTransformation;
  attackerFieldContext?: AbilityFieldContext;
  itemsMap?: Record<string, ItemData>;
  masterOverride?: boolean;
  runDestinyKnot?: boolean;
  runThroatSpray?: boolean;
  runReactiveSwitch?: boolean;
  runAttackerHerbs?: boolean;
  runDefenderHerbs?: boolean;
}

export interface PostHitHeldItemPipelineResult {
  updatedAttacker?: PokemonInstance;
  updatedDefender?: PokemonInstance;
  attackerChanged: boolean;
  defenderChanged: boolean;
  attackerModifiers: StatModifiers;
  attackerChannels: DetailedStatModifiers;
  attackerModifiersChanged: boolean;
  defenderModifiers: StatModifiers;
  defenderChannels: DetailedStatModifiers;
  defenderModifiersChanged: boolean;
  destinyKnotReflected: boolean;
  throatSprayTriggered: boolean;
  reactiveSwitch: ReactiveSwitchPipelineInfo | null;
  attackerWhiteHerbClearedChannels: Array<keyof StatModifiers>;
  defenderWhiteHerbClearedChannels: Array<keyof StatModifiers>;
  notes: string[];
}

/**
 * Corebook v3.0 ITA [p. 132-133]:
 * Shared deterministic post-hit held-item orchestration used by both Local Arena
 * and Live Room in the exact same order:
 *   1. Destincomune (Destiny Knot infatuation reflection)
 *   2. Spray Gola (Throat Spray +1 Special after Sound move)
 *   3. Cartelrosso / Pulsantefuga (Red Card / Eject Button reactive switch)
 *   4. Erbachiara (White Herb negative stat clear — attacker then defender)
 *   5. Mentalerba (Mental Herb infatuation/taunt/encore clear — attacker then defender)
 */
export function resolvePostHitHeldItemPipeline(
  input: PostHitHeldItemPipelineInput,
): PostHitHeldItemPipelineResult {
  let nextAttacker = input.attacker;
  let nextDefender = input.defender;
  let attackerChanged = false;
  let defenderChanged = false;
  let nextAttackerModifiers: StatModifiers = {
    ...(input.attackerModifiers ?? {}),
  };
  let nextAttackerChannels: DetailedStatModifiers = {
    ...(input.attackerChannels ?? {}),
  };
  let attackerModifiersChanged = false;
  let nextDefenderModifiers: StatModifiers = {
    ...(input.defenderModifiers ?? {}),
  };
  let nextDefenderChannels: DetailedStatModifiers = {
    ...(input.defenderChannels ?? {}),
  };
  let defenderModifiersChanged = false;

  let destinyKnotReflected = false;
  let throatSprayTriggered = false;
  let reactiveSwitch: ReactiveSwitchPipelineInfo | null = null;
  let attackerWhiteHerbClearedChannels: Array<keyof StatModifiers> = [];
  let defenderWhiteHerbClearedChannels: Array<keyof StatModifiers> = [];
  const notes: string[] = [];

  // 1. Destincomune (Destiny Knot)
  if (
    input.runDestinyKnot !== false &&
    nextAttacker &&
    nextDefender &&
    nextAttacker.currentHp > 0
  ) {
    const defenderIsInfatuatedAfter = Boolean(
      nextDefender.isInfatuated ||
        (nextDefender.statuses ?? []).some((s) => s.id === 'infatuation'),
    );
    const attackerAlreadyInfatuated = Boolean(
      nextAttacker.isInfatuated ||
        (nextAttacker.statuses ?? []).some((s) => s.id === 'infatuation'),
    );
    if (
      !input.defenderWasInfatuatedBefore &&
      defenderIsInfatuatedAfter &&
      !attackerAlreadyInfatuated
    ) {
      const dkRes = checkDestinyKnotReflection(
        nextDefender,
        nextAttacker,
        input.itemsMap,
      );
      if (dkRes.reflected) {
        const applied = applyDestinyKnotReflectionToAttacker({
          attacker: nextAttacker,
          defender: nextDefender,
          attackerSpecies: input.attackerSpecies,
          attackerTransform: input.attackerTransform,
          weather: input.weather,
          terrain: input.terrain,
          itemsMap: input.itemsMap,
          attackerFieldContext: input.attackerFieldContext,
          masterOverride: input.masterOverride,
          logText: dkRes.logText,
        });
        if (applied.reflected) {
          nextAttacker = applied.updatedAttacker;
          attackerChanged = true;
          destinyKnotReflected = true;
        }
        if (applied.noteIt) {
          notes.push(applied.noteIt);
        }
      }
    }
  }

  // 2. Spray Gola (Throat Spray)
  if (input.runThroatSpray !== false && nextAttacker && input.move) {
    const sprayRes = tryTriggerThroatSpray(
      nextAttacker,
      input.move,
      nextAttackerModifiers,
      input.itemsMap,
    );
    if (sprayRes.triggered) {
      nextAttacker = sprayRes.updatedPokemon;
      attackerChanged = true;
      throatSprayTriggered = true;
      const statRes = applyNonStackingStatChange(
        nextAttackerChannels,
        'special',
        1,
        nextAttackerModifiers.special,
      );
      nextAttackerChannels = statRes.next;
      if (statRes.changed) {
        nextAttackerModifiers = {
          ...nextAttackerModifiers,
          special: statRes.netValue,
        };
        attackerModifiersChanged = true;
      }
      if (sprayRes.logText) {
        notes.push(sprayRes.logText);
      }
    }
  }

  // 3. Cartelrosso / Pulsantefuga (Red Card / Eject Button)
  const damageTaken = input.damageTaken ?? 0;
  if (
    input.runReactiveSwitch !== false &&
    nextDefender &&
    !input.attackNegated &&
    damageTaken > 0 &&
    nextDefender.currentHp > 0
  ) {
    const swRes = tryTriggerReactiveSwitchItem(nextDefender, damageTaken, {
      itemsMap: input.itemsMap,
      round: input.currentRound,
      masterOverride: input.masterOverride,
    });
    if (swRes.triggered) {
      nextDefender = swRes.updatedDefender;
      defenderChanged = true;
      reactiveSwitch = {
        triggered: true,
        kind: swRes.kind,
        switchTarget: swRes.switchTarget,
        logText: swRes.logText,
      };
      if (swRes.logText) {
        notes.push(swRes.logText);
      }
    }
  }

  // 4. Erbachiara (White Herb) — attacker then defender
  if (input.runAttackerHerbs !== false && nextAttacker) {
    const wh = tryTriggerWhiteHerb(
      nextAttacker,
      nextAttackerModifiers,
      input.itemsMap,
    );
    if (wh.triggered) {
      nextAttacker = wh.updatedPokemon;
      attackerChanged = true;
      attackerWhiteHerbClearedChannels = wh.clearedChannels;
      const cleared = clearNegativeStatChannels(
        nextAttackerModifiers,
        nextAttackerChannels,
        wh.clearedChannels,
      );
      nextAttackerModifiers = cleared.modifiers;
      nextAttackerChannels = cleared.channels;
      attackerModifiersChanged = true;
      if (wh.logText) {
        notes.push(wh.logText);
      }
    }
  }

  if (input.runDefenderHerbs !== false && nextDefender) {
    const wh = tryTriggerWhiteHerb(
      nextDefender,
      nextDefenderModifiers,
      input.itemsMap,
    );
    if (wh.triggered) {
      nextDefender = wh.updatedPokemon;
      defenderChanged = true;
      defenderWhiteHerbClearedChannels = wh.clearedChannels;
      const cleared = clearNegativeStatChannels(
        nextDefenderModifiers,
        nextDefenderChannels,
        wh.clearedChannels,
      );
      nextDefenderModifiers = cleared.modifiers;
      nextDefenderChannels = cleared.channels;
      defenderModifiersChanged = true;
      if (wh.logText) {
        notes.push(wh.logText);
      }
    }
  }

  // 5. Mentalerba (Mental Herb) — attacker then defender
  if (input.runAttackerHerbs !== false && nextAttacker) {
    const mh = tryTriggerMentalHerb(nextAttacker, input.itemsMap);
    if (mh.triggered) {
      nextAttacker = mh.updatedPokemon;
      attackerChanged = true;
      if (mh.logText) {
        notes.push(mh.logText);
      }
    }
  }

  if (input.runDefenderHerbs !== false && nextDefender) {
    const mh = tryTriggerMentalHerb(nextDefender, input.itemsMap);
    if (mh.triggered) {
      nextDefender = mh.updatedPokemon;
      defenderChanged = true;
      if (mh.logText) {
        notes.push(mh.logText);
      }
    }
  }

  return {
    updatedAttacker: nextAttacker,
    updatedDefender: nextDefender,
    attackerChanged,
    defenderChanged,
    attackerModifiers: nextAttackerModifiers,
    attackerChannels: nextAttackerChannels,
    attackerModifiersChanged,
    defenderModifiers: nextDefenderModifiers,
    defenderChannels: nextDefenderChannels,
    defenderModifiersChanged,
    destinyKnotReflected,
    throatSprayTriggered,
    reactiveSwitch,
    attackerWhiteHerbClearedChannels,
    defenderWhiteHerbClearedChannels,
    notes,
  };
}
