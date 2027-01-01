import type {
  ActiveTransformation,
  ArenaState,
  DetailedStatModifiers,
  ItemData,
  MoveData,
  MoveStatChange,
  PokemonInstance,
  PokemonSpecies,
  StatModifiers,
  TerrainId,
  WeatherId,
} from '../types';
import {
  checkPowderMoveImmunity,
  createBattleResolutionContext,
  getEffectiveAbilityId,
  resolveStatChangeWithAbilities,
  type AbilityFieldContext,
  type BattleResolutionContext,
} from './abilities';
import { resolveCrescitaStatDelta } from './arenaActionRules';
import {
  applyNonStackingStatChange,
  applyVolatileBadges,
  type DamageRollResult,
} from './combat';
import { applyDestinyKnotReflectionToAttacker } from './combatItemStancePipeline';
import { checkClearAmuletStatDropBlock } from './heldItems';
import {
  checkBatonPassSelfBoostLock,
  doesMoveBypassSubstitute,
} from './moveFormulas';
import {
  STATUS_LABELS_IT,
  inflictStatus,
  resolveContactStatusAbilities,
} from './statuses';
import { checkMaxImmunity } from './transformations';

export const STAT_MODIFIER_LABELS_IT: Record<keyof StatModifiers, string> = {
  strength: 'Forza',
  special: 'Speciale',
  dexterity: 'Destrezza',
  defense: 'Difesa',
  spDefense: 'Dif. Sp.',
  accuracy: 'Precisione',
};

/**
 * Normalizes singular `statChange` and plural `statChanges` on a chance effect
 * into one ordered list without duplicates.
 */
export function normalizeChanceStatChanges(effect: {
  statChange?: MoveStatChange;
  statChanges?: readonly MoveStatChange[];
}): MoveStatChange[] {
  const result: MoveStatChange[] = [];
  const seen = new Set<string>();
  const addEntry = (sc?: MoveStatChange) => {
    if (!sc) return;
    const key = `${sc.target}:${sc.stat}:${sc.delta}`;
    if (seen.has(key)) return;
    seen.add(key);
    result.push(sc);
  };
  addEntry(effect.statChange);
  if (Array.isArray(effect.statChanges)) {
    for (const sc of effect.statChanges) {
      addEntry(sc);
    }
  }
  return result;
}

export interface ResolveCombatantModifierChannelsParams {
  arena: Pick<
    ArenaState,
    | 'attackerId'
    | 'defenderId'
    | 'attackerModifierChannels'
    | 'defenderModifierChannels'
    | 'modifierChannelsByRefId'
  >;
  refId: string;
  attackerRefId?: string | null;
  defenderRefId?: string | null;
}

/**
 * Resolves a combatant's DetailedStatModifiers from `arena.modifierChannelsByRefId`
 * with safe fallback to primary attacker/defender channel slots and `{}` for legacy saves.
 */
export function resolveCombatantModifierChannels(
  params: ResolveCombatantModifierChannelsParams,
): DetailedStatModifiers {
  const { arena, refId } = params;
  const primaryAttackerId =
    params.attackerRefId !== undefined ? params.attackerRefId : arena.attackerId;
  const primaryDefenderId =
    params.defenderRefId !== undefined ? params.defenderRefId : arena.defenderId;

  const mapped = arena.modifierChannelsByRefId?.[refId];
  if (mapped && Object.keys(mapped).length > 0) {
    return { ...mapped };
  }
  if (primaryDefenderId && refId === primaryDefenderId) {
    return { ...(arena.defenderModifierChannels ?? {}) };
  }
  if (primaryAttackerId && refId === primaryAttackerId) {
    return { ...(arena.attackerModifierChannels ?? {}) };
  }
  return { ...(mapped ?? {}) };
}

export interface ApplyStatChangeToChannelsInput {
  modifiers: StatModifiers;
  channels?: DetailedStatModifiers;
  stat: keyof StatModifiers;
  delta: number;
  stacking?: boolean;
  sourceLabelIt?: string;
}

export interface ApplyStatChangeToChannelsResult {
  modifiers: StatModifiers;
  channels: DetailedStatModifiers;
  netValue: number;
  changed: boolean;
  capped: boolean;
  noteIt?: string;
}

/**
 * Corebook v3.0 ITA [pp. 78-79]:
 * Applies a stat modification through `applyNonStackingStatChange` backed by
 * `DetailedStatModifiers` channels, returning updated net modifiers, updated
 * channels, and an Italian soft note when a non-stacking channel or ±3 ceiling
 * prevents further stacking.
 */
export function applyStatChangeToChannels(
  input: ApplyStatChangeToChannelsInput,
): ApplyStatChangeToChannelsResult {
  const { modifiers, channels, stat, delta, stacking, sourceLabelIt } = input;
  const currentNet = modifiers[stat] ?? 0;
  const res = applyNonStackingStatChange(
    channels,
    stat,
    delta,
    currentNet,
    stacking ? { stacking: true } : undefined,
  );

  const nextModifiers: StatModifiers = res.changed
    ? { ...modifiers, [stat]: res.netValue }
    : modifiers;
  const capped = delta !== 0 && !res.changed;

  let noteIt: string | undefined;
  if (capped) {
    const statLabel = STAT_MODIFIER_LABELS_IT[stat];
    const prefix = sourceLabelIt ? `${sourceLabelIt}: ` : '';
    if (stacking) {
      noteIt = `${prefix}limite massimo ${delta > 0 ? '+3' : '-3'} ${statLabel} già raggiunto`;
    } else {
      noteIt = `${prefix}${statLabel} ${delta > 0 ? 'già potenziata' : 'già ridotta'} (nessun accumulo)`;
    }
  }

  return {
    modifiers: nextModifiers,
    channels: res.next,
    netValue: res.netValue,
    changed: res.changed,
    capped,
    ...(noteIt ? { noteIt } : {}),
  };
}

export interface TargetSubstituteProtectionParams {
  target: Pick<PokemonInstance, 'substituteHp'>;
  move?: MoveData | null;
  attacker?: PokemonInstance | null;
  bypassSubstitute?: boolean;
  fieldContext?: AbilityFieldContext;
}

/**
 * Corebook v3.0 ITA [p. 547]:
 * Returns true when the target has an active Substitute that blocks
 * non-damage secondary effects for the given move and attacker.
 */
export function isTargetProtectedBySubstitute(
  params: TargetSubstituteProtectionParams,
): boolean {
  const { target, move, attacker, bypassSubstitute, fieldContext } = params;
  if ((target.substituteHp ?? 0) <= 0) return false;
  const bypass =
    bypassSubstitute !== undefined
      ? bypassSubstitute
      : move
        ? doesMoveBypassSubstitute(
            move,
            attacker ?? undefined,
            attacker ? getEffectiveAbilityId(attacker, fieldContext) : undefined,
            fieldContext,
          )
        : false;
  return !bypass;
}

export interface ResolveTargetSecondaryEffectsInput {
  move: MoveData;
  attacker: PokemonInstance;
  attackerSpecies?: PokemonSpecies | null;
  attackerTransform?: ActiveTransformation | null;
  target: PokemonInstance;
  targetSpecies: PokemonSpecies;
  weather?: WeatherId;
  terrain?: TerrainId;
  attackDodged?: boolean;
  applySelfEffects?: boolean;
  skipAttackerStatKeys?: ReadonlyArray<keyof StatModifiers>;
  attackerModifiers: StatModifiers;
  attackerChannels?: DetailedStatModifiers;
  targetModifiers: StatModifiers;
  targetChannels?: DetailedStatModifiers;
  chanceResults?: DamageRollResult['chanceResults'];
  postMoveFlinch?: boolean;
  postMoveTrappedRounds?: number;
  bypassSubstitute?: boolean;
  targetTransform?: ActiveTransformation | null;
  masterOverride?: boolean;
  itemsMap?: Record<string, ItemData>;
  fieldContext?: AbilityFieldContext;
}

export interface ResolveTargetSecondaryEffectsResult {
  updatedAttacker: PokemonInstance;
  updatedTarget: PokemonInstance;
  attackerModifiers: StatModifiers;
  attackerChannels: DetailedStatModifiers;
  attackerModifiersChanged: boolean;
  targetModifiers: StatModifiers;
  targetChannels: DetailedStatModifiers;
  targetModifiersChanged: boolean;
  attackerStatDeltas: Partial<StatModifiers>;
  targetStatDeltas: Partial<StatModifiers>;
  targetProtectedBySubstitute: boolean;
  blockedBySubstitute: {
    statChanges: boolean;
    status: boolean;
    chanceEffects: boolean;
    volatileBadges: boolean;
  };
  notes: string[];
  compactTargetNotes: string[];
  destinyKnotReflected?: boolean;
}

function pushUnique(list: string[], value: string): void {
  if (value && !list.includes(value)) {
    list.push(value);
  }
}

/**
 * Unified pure secondary-effect pipeline shared by single-target and multi-target
 * hit resolution. Enforces Pokérole Corebook v3.0 non-stacking stat channels
 * [pp. 78-79] and active Substitute blocking [p. 547].
 */
export function resolveTargetSecondaryEffects(
  input: ResolveTargetSecondaryEffectsInput,
): ResolveTargetSecondaryEffectsResult {
  const {
    move,
    attackerSpecies,
    attackerTransform,
    targetSpecies,
    weather,
    terrain,
    attackDodged = false,
    applySelfEffects = true,
    skipAttackerStatKeys,
    chanceResults,
    postMoveFlinch = false,
    postMoveTrappedRounds = 0,
    bypassSubstitute,
    targetTransform,
    masterOverride = false,
    itemsMap,
    fieldContext,
  } = input;

  let nextAttacker: PokemonInstance = input.attacker;
  let nextTarget: PokemonInstance = input.target;
  let nextAtkMods: StatModifiers = { ...input.attackerModifiers };
  let nextAtkChannels: DetailedStatModifiers = {
    ...(input.attackerChannels ?? {}),
  };
  let atkModsChanged = false;
  let nextTargetMods: StatModifiers = { ...input.targetModifiers };
  let nextTargetChannels: DetailedStatModifiers = {
    ...(input.targetChannels ?? {}),
  };
  let targetModsChanged = false;

  const attackerStatDeltas: Partial<StatModifiers> = {};
  const targetStatDeltas: Partial<StatModifiers> = {};
  const notes: string[] = [];
  const compactTargetNotes: string[] = [];

  const targetProtectedBySub = isTargetProtectedBySubstitute({
    target: nextTarget,
    move,
    attacker: nextAttacker,
    bypassSubstitute,
    fieldContext,
  });

  const blockedBySubstitute = {
    statChanges: false,
    status: false,
    chanceEffects: false,
    volatileBadges: false,
  };

  const powderCheck =
    move.isPowder && !attackDodged
      ? checkPowderMoveImmunity(nextTarget, targetSpecies, {
          activeTransform: targetTransform,
          attacker: nextAttacker,
          fieldContext,
          itemsMap,
          masterOverride,
          targetName: nextTarget.nickname,
        })
      : null;

  let destinyKnotAttempted = false;
  let destinyKnotReflected = false;

  const tryReflectInfatuationToAttacker = (logText?: string) => {
    if (destinyKnotAttempted) return;
    destinyKnotAttempted = true;
    const dkApplied = applyDestinyKnotReflectionToAttacker({
      attacker: nextAttacker,
      defender: nextTarget,
      attackerSpecies,
      attackerTransform,
      weather: weather ?? fieldContext?.weather,
      terrain,
      itemsMap,
      attackerFieldContext: fieldContext,
      masterOverride,
      logText,
    });
    if (dkApplied.reflected) {
      nextAttacker = dkApplied.updatedAttacker;
      destinyKnotReflected = true;
    }
    if (dkApplied.noteIt) {
      pushUnique(notes, dkApplied.noteIt);
    }
  };

  const skipSelfSet =
    skipAttackerStatKeys && skipAttackerStatKeys.length > 0
      ? new Set(skipAttackerStatKeys)
      : null;

  const attackerDeltaChannels: DetailedStatModifiers = {};
  const targetDeltaChannels: DetailedStatModifiers = {};

  const recordNonStackingDelta = (
    deltasMap: Partial<StatModifiers>,
    channelsMap: DetailedStatModifiers,
    stat: keyof StatModifiers,
    delta: number,
  ) => {
    const res = applyNonStackingStatChange(channelsMap, stat, delta, 0);
    channelsMap[stat] = res.next[stat];
    if (res.netValue !== 0) {
      deltasMap[stat] = res.netValue;
    } else {
      delete deltasMap[stat];
    }
  };

  const applySelfStatDelta = (
    stat: keyof StatModifiers,
    delta: number,
    options?: { isSelfInflicted?: boolean; source?: PokemonInstance; ignoreSelfEffectsFlag?: boolean },
  ) => {
    if (!delta || (!applySelfEffects && !options?.ignoreSelfEffectsFlag)) return;
    const isSelfInflicted = options?.isSelfInflicted ?? true;
    const sourcePokemon = options?.source ?? nextAttacker;
    if (delta < 0 && !isSelfInflicted) {
      const clearAmuletCheck = checkClearAmuletStatDropBlock(nextAttacker, {
        isSelfInflicted: false,
        itemsMap,
        masterOverride,
        attacker: sourcePokemon,
        fieldContext,
      });
      if (clearAmuletCheck.blocked) {
        if (clearAmuletCheck.blockedReason) {
          pushUnique(notes, clearAmuletCheck.blockedReason);
        }
        return;
      }
    }
    const abRes = resolveStatChangeWithAbilities({
      target: nextAttacker,
      source: sourcePokemon,
      stat,
      delta,
      isSelfInflicted,
      fieldContext,
    });
    if (abRes.reasonIt) {
      pushUnique(notes, `${nextAttacker.nickname}: ${abRes.reasonIt}`);
    }
    if (abRes.blocked || abRes.effectiveDelta === 0) return;

    const effectiveDelta = abRes.effectiveDelta;
    if (isSelfInflicted && effectiveDelta > 0) {
      const bpLock = checkBatonPassSelfBoostLock(nextAttacker, {
        isSelfInflicted: true,
        statDelta: effectiveDelta,
        masterOverride,
      });
      if (bpLock.blocked) {
        if (bpLock.warningIt) {
          pushUnique(notes, bpLock.warningIt);
        }
        return;
      }
      if (bpLock.warningIt) {
        pushUnique(notes, bpLock.warningIt);
      }
    }

    recordNonStackingDelta(
      attackerStatDeltas,
      attackerDeltaChannels,
      stat,
      effectiveDelta,
    );
    const res = applyStatChangeToChannels({
      modifiers: nextAtkMods,
      channels: nextAtkChannels,
      stat,
      delta: effectiveDelta,
      sourceLabelIt: move.nameIt,
    });
    nextAtkMods = res.modifiers;
    nextAtkChannels = res.channels;
    if (res.changed) {
      atkModsChanged = true;
    } else if (res.noteIt) {
      pushUnique(notes, `${nextAttacker.nickname}: ${res.noteIt}`);
    }

    if (abRes.reactiveStatBoost && abRes.reactiveStatBoost.delta !== 0) {
      const bonusStat = abRes.reactiveStatBoost.stat;
      const bonusDelta = abRes.reactiveStatBoost.delta;
      nextAttacker = {
        ...nextAttacker,
        [abRes.reactiveStatBoost.markFlag]: true,
      };
      recordNonStackingDelta(
        attackerStatDeltas,
        attackerDeltaChannels,
        bonusStat,
        bonusDelta,
      );
      const bonusRes = applyStatChangeToChannels({
        modifiers: nextAtkMods,
        channels: nextAtkChannels,
        stat: bonusStat,
        delta: bonusDelta,
        sourceLabelIt: move.nameIt,
      });
      nextAtkMods = bonusRes.modifiers;
      nextAtkChannels = bonusRes.channels;
      if (bonusRes.changed) {
        atkModsChanged = true;
      } else if (bonusRes.noteIt) {
        pushUnique(notes, `${nextAttacker.nickname}: ${bonusRes.noteIt}`);
      }
    }
  };

  const applyTargetStatDelta = (stat: keyof StatModifiers, delta: number) => {
    if (!delta) return;
    if (delta < 0) {
      const clearAmuletCheck = checkClearAmuletStatDropBlock(nextTarget, {
        isSelfInflicted: false,
        itemsMap,
        masterOverride,
        attacker: nextAttacker,
        fieldContext,
      });
      if (clearAmuletCheck.blocked) {
        if (clearAmuletCheck.blockedReason) {
          pushUnique(notes, clearAmuletCheck.blockedReason);
        }
        return;
      }
    }
    const abRes = resolveStatChangeWithAbilities({
      target: nextTarget,
      source: nextAttacker,
      stat,
      delta,
      isSelfInflicted: false,
      fieldContext,
    });
    if (abRes.reasonIt) {
      pushUnique(notes, `${nextTarget.nickname}: ${abRes.reasonIt}`);
    }
    if (abRes.reflectedToSource) {
      applySelfStatDelta(
        abRes.reflectedToSource.stat,
        abRes.reflectedToSource.delta,
        {
          isSelfInflicted: false,
          source: nextTarget,
          ignoreSelfEffectsFlag: true,
        },
      );
    }
    if (abRes.blocked || abRes.effectiveDelta === 0) return;

    const effectiveDelta = abRes.effectiveDelta;
    recordNonStackingDelta(
      targetStatDeltas,
      targetDeltaChannels,
      stat,
      effectiveDelta,
    );
    const res = applyStatChangeToChannels({
      modifiers: nextTargetMods,
      channels: nextTargetChannels,
      stat,
      delta: effectiveDelta,
      sourceLabelIt: move.nameIt,
    });
    nextTargetMods = res.modifiers;
    nextTargetChannels = res.channels;
    if (res.changed) {
      targetModsChanged = true;
    } else if (res.noteIt) {
      pushUnique(notes, `${nextTarget.nickname}: ${res.noteIt}`);
    }

    if (abRes.reactiveStatBoost && abRes.reactiveStatBoost.delta !== 0) {
      const bonusStat = abRes.reactiveStatBoost.stat;
      const bonusDelta = abRes.reactiveStatBoost.delta;
      nextTarget = {
        ...nextTarget,
        [abRes.reactiveStatBoost.markFlag]: true,
      };
      recordNonStackingDelta(
        targetStatDeltas,
        targetDeltaChannels,
        bonusStat,
        bonusDelta,
      );
      const bonusRes = applyStatChangeToChannels({
        modifiers: nextTargetMods,
        channels: nextTargetChannels,
        stat: bonusStat,
        delta: bonusDelta,
        sourceLabelIt: move.nameIt,
      });
      nextTargetMods = bonusRes.modifiers;
      nextTargetChannels = bonusRes.channels;
      if (bonusRes.changed) {
        targetModsChanged = true;
      } else if (bonusRes.noteIt) {
        pushUnique(notes, `${nextTarget.nickname}: ${bonusRes.noteIt}`);
      }
    }
  };

  // 1. Move guaranteed stat changes
  if (move.statChanges) {
    for (const sc of move.statChanges) {
      const isSelf = sc.target === 'self';
      if (!isSelf && (attackDodged || targetProtectedBySub)) {
        if (targetProtectedBySub && !attackDodged) {
          blockedBySubstitute.statChanges = true;
          pushUnique(
            notes,
            `Il Sostituto di ${nextTarget.nickname} blocca la variazione di statistica.`,
          );
          pushUnique(compactTargetNotes, 'Sostituto blocca stat');
        }
        continue;
      }
      if (!isSelf && powderCheck?.blocked) {
        if (powderCheck.reasonIt) {
          pushUnique(notes, powderCheck.reasonIt);
        }
        pushUnique(compactTargetNotes, 'Immune a Polvere');
        continue;
      }
      if (!isSelf && powderCheck?.warningIt) {
        pushUnique(notes, powderCheck.warningIt);
      }
      if (isSelf && skipSelfSet?.has(sc.stat)) {
        continue;
      }
      const delta = resolveCrescitaStatDelta(
        move.id,
        sc.delta,
        weather ?? 'none',
      );
      if (isSelf) {
        applySelfStatDelta(sc.stat, delta);
      } else {
        applyTargetStatDelta(sc.stat, delta);
      }
    }
  }

  // 2. Move guaranteed status
  if (move.guaranteedStatus && !attackDodged) {
    if (targetProtectedBySub) {
      blockedBySubstitute.status = true;
      pushUnique(
        notes,
        `Il Sostituto di ${nextTarget.nickname} blocca lo stato.`,
      );
      pushUnique(compactTargetNotes, 'Sostituto blocca stato');
    } else if (powderCheck?.blocked) {
      if (powderCheck.reasonIt) {
        pushUnique(notes, powderCheck.reasonIt);
      }
      pushUnique(compactTargetNotes, 'Immune a Polvere');
    } else {
      if (powderCheck?.warningIt) {
        pushUnique(notes, powderCheck.warningIt);
      }
      const stRes = inflictStatus(
        nextTarget,
        targetSpecies,
        move.guaranteedStatus,
        {
          terrain,
          weather: weather ?? fieldContext?.weather,
          activeTransform: targetTransform ?? undefined,
          attackerAbility: nextAttacker,
          masterOverride,
          fieldContext,
          sourcePokemon: nextAttacker,
          itemsMap,
        },
      );
      if (stRes.blockedReason) {
        pushUnique(notes, stRes.blockedReason);
      } else if (stRes.appliedId) {
        nextTarget = stRes.updatedPokemon;
        const label = STATUS_LABELS_IT[stRes.appliedId];
        pushUnique(notes, `${nextTarget.nickname} ora ha ${label}`);
        pushUnique(compactTargetNotes, label);
        if (stRes.warningIt) {
          pushUnique(notes, stRes.warningIt);
        }
        if (stRes.reflectedInfatuation) {
          tryReflectInfatuationToAttacker(stRes.reflectedInfatuationLogIt);
        }
      }
    }
  }

  // 3. Chance-dice secondary effects
  if (chanceResults && !attackDodged) {
    for (const ch of chanceResults) {
      if (!ch.roll.triggered) continue;
      if (ch.status === 'flinch') {
        if (targetProtectedBySub) {
          blockedBySubstitute.chanceEffects = true;
          pushUnique(
            notes,
            `Il Sostituto di ${nextTarget.nickname} blocca l'effetto secondario.`,
          );
          pushUnique(compactTargetNotes, 'Sostituto blocca effetto');
        } else if (powderCheck?.blocked) {
          if (powderCheck.reasonIt) {
            pushUnique(notes, powderCheck.reasonIt);
          }
          pushUnique(compactTargetNotes, 'Immune a Polvere');
        } else {
          if (powderCheck?.warningIt) {
            pushUnique(notes, powderCheck.warningIt);
          }
          const maxFlinchCheck = checkMaxImmunity(targetTransform, 'flinch', {
            targetName: nextTarget.nickname,
            moveName: move.nameIt,
            masterOverride,
          });
          if (maxFlinchCheck.blocked) {
            if (maxFlinchCheck.reasonIt) {
              pushUnique(notes, maxFlinchCheck.reasonIt);
            }
          } else {
            if (maxFlinchCheck.warningIt) {
              pushUnique(notes, maxFlinchCheck.warningIt);
            }
            const wasFlinched = Boolean(nextTarget.flinched);
            if (!wasFlinched) {
              nextTarget = applyVolatileBadges(
                nextTarget,
                { flinched: true },
                { attackerAbility: nextAttacker },
              );
            }
            if (nextTarget.flinched) {
              pushUnique(notes, `${nextTarget.nickname} tentenna!`);
              pushUnique(compactTargetNotes, 'Tentenna');
            } else {
              pushUnique(
                notes,
                `${nextTarget.nickname} è immune al Tentennamento!`,
              );
            }
          }
        }
      } else if (ch.status) {
        if (targetProtectedBySub) {
          blockedBySubstitute.chanceEffects = true;
          pushUnique(
            notes,
            `Il Sostituto di ${nextTarget.nickname} blocca l'effetto secondario.`,
          );
          pushUnique(compactTargetNotes, 'Sostituto blocca effetto');
        } else if (powderCheck?.blocked) {
          if (powderCheck.reasonIt) {
            pushUnique(notes, powderCheck.reasonIt);
          }
          pushUnique(compactTargetNotes, 'Immune a Polvere');
        } else {
          if (powderCheck?.warningIt) {
            pushUnique(notes, powderCheck.warningIt);
          }
          const stRes = inflictStatus(nextTarget, targetSpecies, ch.status, {
            terrain,
            weather: weather ?? fieldContext?.weather,
            activeTransform: targetTransform ?? undefined,
            attackerAbility: nextAttacker,
            masterOverride,
            fieldContext,
            sourcePokemon: nextAttacker,
            itemsMap,
          });
          if (stRes.blockedReason) {
            pushUnique(notes, stRes.blockedReason);
          } else if (stRes.appliedId) {
            nextTarget = stRes.updatedPokemon;
            const label = STATUS_LABELS_IT[stRes.appliedId];
            pushUnique(
              notes,
              `${nextTarget.nickname} subisce ${label}${
                stRes.immediateDamage > 0 ? ` (−${stRes.immediateDamage} PS)` : ''
              }`,
            );
            pushUnique(compactTargetNotes, label);
            if (stRes.warningIt) {
              pushUnique(notes, stRes.warningIt);
            }
            if (stRes.reflectedInfatuation) {
              tryReflectInfatuationToAttacker(stRes.reflectedInfatuationLogIt);
            }
          }
        }
      }

      const chanceStatChanges = normalizeChanceStatChanges(ch);
      for (const sc of chanceStatChanges) {
        if (sc.target === 'self') {
          applySelfStatDelta(sc.stat, sc.delta);
        } else if (targetProtectedBySub) {
          blockedBySubstitute.chanceEffects = true;
          pushUnique(
            notes,
            `Il Sostituto di ${nextTarget.nickname} blocca l'effetto secondario.`,
          );
          pushUnique(compactTargetNotes, 'Sostituto blocca effetto');
        } else if (powderCheck?.blocked) {
          if (powderCheck.reasonIt) {
            pushUnique(notes, powderCheck.reasonIt);
          }
          pushUnique(compactTargetNotes, 'Immune a Polvere');
        } else {
          if (powderCheck?.warningIt) {
            pushUnique(notes, powderCheck.warningIt);
          }
          applyTargetStatDelta(sc.stat, sc.delta);
        }
      }
    }
  }

  // 4. Post-move volatile badges (flinch / trapped rounds)
  if (!attackDodged && (postMoveFlinch || postMoveTrappedRounds > 0)) {
    if (targetProtectedBySub) {
      blockedBySubstitute.volatileBadges = true;
      pushUnique(
        notes,
        `Il Sostituto di ${nextTarget.nickname} blocca l'effetto secondario.`,
      );
      pushUnique(compactTargetNotes, 'Sostituto blocca effetto');
    } else {
      let effectivePostMoveFlinch = postMoveFlinch;
      if (effectivePostMoveFlinch) {
        const maxFlinchCheck = checkMaxImmunity(targetTransform, 'flinch', {
          targetName: nextTarget.nickname,
          moveName: move.nameIt,
          masterOverride,
        });
        if (maxFlinchCheck.blocked) {
          effectivePostMoveFlinch = false;
          if (maxFlinchCheck.reasonIt) {
            pushUnique(notes, maxFlinchCheck.reasonIt);
          }
        } else if (maxFlinchCheck.warningIt) {
          pushUnique(notes, maxFlinchCheck.warningIt);
        }
      }
      nextTarget = applyVolatileBadges(
        nextTarget,
        {
          flinched: effectivePostMoveFlinch,
          trappedRounds: postMoveTrappedRounds,
        },
        { attackerAbility: nextAttacker },
      );
      if (postMoveTrappedRounds > 0) {
        pushUnique(
          notes,
          `${nextTarget.nickname} è Intrappolato (${
            postMoveTrappedRounds >= 99 ? 'Scena' : `${postMoveTrappedRounds}R`
          })!`,
        );
        pushUnique(compactTargetNotes, 'Intrappolato');
      }
    }
  }

  return {
    updatedAttacker: nextAttacker,
    updatedTarget: nextTarget,
    attackerModifiers: nextAtkMods,
    attackerChannels: nextAtkChannels,
    attackerModifiersChanged: atkModsChanged,
    targetModifiers: nextTargetMods,
    targetChannels: nextTargetChannels,
    targetModifiersChanged: targetModsChanged,
    attackerStatDeltas,
    targetStatDeltas,
    targetProtectedBySubstitute: targetProtectedBySub,
    blockedBySubstitute,
    notes,
    compactTargetNotes,
    ...(destinyKnotReflected ? { destinyKnotReflected: true } : {}),
  };
}

export interface ResolveClashContactEffectsInput {
  move?: MoveData | null;
  attacker: PokemonInstance;
  attackerSpecies: PokemonSpecies;
  defender: PokemonInstance;
  defenderSpecies: PokemonSpecies;
  actualDamage: number;
  rng?: () => number;
  terrain?: TerrainId;
  weather?: WeatherId;
  attackerTransform?: ActiveTransformation | null;
  defenderTransform?: ActiveTransformation | null;
  masterOverride?: boolean;
  itemsMap?: Record<string, ItemData>;
  fieldContext?: AbilityFieldContext;
  activePokemon?: readonly (PokemonInstance | null | undefined)[];
  battleContext?: BattleResolutionContext;
}

export interface ResolveClashContactEffectsResult {
  updatedAttacker: PokemonInstance;
  updatedDefender: PokemonInstance;
  logs: string[];
}

/**
 * Resolves contact status abilities and contact items (e.g. Statico, Corpodifuoco,
 * Velenopunto, Velentocco, Smorzaurti, Destincomune, Vischiopunta) when a Clash
 * damage hit connects (`actualDamage > 0`), honoring active Tera types [p. 624]
 * and full battlefield context.
 */
export function resolveClashContactEffects(
  input: ResolveClashContactEffectsInput,
): ResolveClashContactEffectsResult {
  const {
    move,
    attackerSpecies,
    defenderSpecies,
    actualDamage,
    rng,
    terrain,
    weather,
    attackerTransform,
    defenderTransform,
    masterOverride,
    itemsMap,
    fieldContext,
    activePokemon,
  } = input;
  let updatedAttacker = input.attacker;
  let updatedDefender = input.defender;

  if (!move || actualDamage <= 0) {
    return { updatedAttacker, updatedDefender, logs: [] };
  }

  const battleCtx =
    input.battleContext ??
    createBattleResolutionContext({
      activePokemon,
      fallbackActivePokemon: [updatedAttacker, updatedDefender],
      fieldContext,
      itemsMap,
      weather,
      terrain,
      attackerTransform,
      defenderTransform,
      masterOverride,
    });

  const effectiveAttackerTransform =
    attackerTransform ?? battleCtx.attackerTransform ?? undefined;
  const effectiveDefenderTransform =
    defenderTransform ?? battleCtx.defenderTransform ?? undefined;
  const effectiveAttackerTypes =
    effectiveAttackerTransform?.kind === 'terastallize' &&
    effectiveAttackerTransform.teraType
      ? [effectiveAttackerTransform.teraType]
      : attackerSpecies.types;
  const effectiveDefenderTypes =
    effectiveDefenderTransform?.kind === 'terastallize' &&
    effectiveDefenderTransform.teraType
      ? [effectiveDefenderTransform.teraType]
      : defenderSpecies.types;

  const baseFieldCtx = fieldContext ?? battleCtx.baseFieldContext;
  const contactRes = resolveContactStatusAbilities({
    move,
    attacker: updatedAttacker,
    defender: updatedDefender,
    attackerTypes: effectiveAttackerTypes,
    defenderTypes: effectiveDefenderTypes,
    itemsMap: battleCtx.itemsMap,
    fieldContext: baseFieldCtx,
    activePokemon: battleCtx.activePokemon,
    weather: battleCtx.weather,
    masterOverride: battleCtx.masterOverride,
    battleContext: battleCtx,
    ...(rng ? { rng } : {}),
  });

  if (!contactRes.isContact) {
    return { updatedAttacker, updatedDefender, logs: [] };
  }

  // Apply Vischiopunta (Sticky Barb) item transfers [p. 133] before status application
  if (contactRes.updatedAttacker) {
    updatedAttacker = contactRes.updatedAttacker;
  }
  if (contactRes.updatedDefender) {
    updatedDefender = contactRes.updatedDefender;
  }

  const attackerInflictFieldCtx = battleCtx.forSubject(
    updatedAttacker,
    baseFieldCtx,
  );
  const defenderInflictFieldCtx = battleCtx.forSubject(
    updatedDefender,
    baseFieldCtx,
  );

  if (contactRes.attackerStatus) {
    const stRes = inflictStatus(
      updatedAttacker,
      attackerSpecies,
      contactRes.attackerStatus,
      {
        terrain: battleCtx.terrain,
        weather: battleCtx.weather,
        activeTransform: effectiveAttackerTransform,
        attackerAbility: updatedDefender,
        sourcePokemon: updatedDefender,
        masterOverride: battleCtx.masterOverride,
        itemsMap: battleCtx.itemsMap,
        fieldContext: attackerInflictFieldCtx,
        battleContext: battleCtx,
      },
    );
    if (!stRes.blockedReason) {
      updatedAttacker = stRes.updatedPokemon;
    }
  }
  if (contactRes.defenderStatus) {
    const stRes = inflictStatus(
      updatedDefender,
      defenderSpecies,
      contactRes.defenderStatus,
      {
        terrain: battleCtx.terrain,
        weather: battleCtx.weather,
        activeTransform: effectiveDefenderTransform,
        attackerAbility: updatedAttacker,
        sourcePokemon: updatedAttacker,
        masterOverride: battleCtx.masterOverride,
        itemsMap: battleCtx.itemsMap,
        fieldContext: defenderInflictFieldCtx,
        battleContext: battleCtx,
      },
    );
    if (!stRes.blockedReason) {
      updatedDefender = stRes.updatedPokemon;
    }
  }

  return {
    updatedAttacker,
    updatedDefender,
    logs: contactRes.logs,
  };
}
