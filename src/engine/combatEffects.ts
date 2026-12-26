import type {
  ArenaState,
  DetailedStatModifiers,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  StatModifiers,
  WeatherId,
} from '../types';
import { getEffectiveAbilityId } from './abilities';
import { resolveCrescitaStatDelta } from './arenaActionRules';
import {
  applyNonStackingStatChange,
  applyVolatileBadges,
  type DamageRollResult,
} from './combat';
import { doesMoveBypassSubstitute } from './moveFormulas';
import {
  STATUS_LABELS_IT,
  inflictStatus,
  resolveContactStatusAbilities,
} from './statuses';

export const STAT_MODIFIER_LABELS_IT: Record<keyof StatModifiers, string> = {
  strength: 'Forza',
  special: 'Speciale',
  dexterity: 'Destrezza',
  defense: 'Difesa',
  spDefense: 'Dif. Sp.',
  accuracy: 'Precisione',
};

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
}

/**
 * Corebook v3.0 ITA [p. 547]:
 * Returns true when the target has an active Substitute that blocks
 * non-damage secondary effects for the given move and attacker.
 */
export function isTargetProtectedBySubstitute(
  params: TargetSubstituteProtectionParams,
): boolean {
  const { target, move, attacker, bypassSubstitute } = params;
  if ((target.substituteHp ?? 0) <= 0) return false;
  const bypass =
    bypassSubstitute !== undefined
      ? bypassSubstitute
      : move
        ? doesMoveBypassSubstitute(
            move,
            attacker ?? undefined,
            attacker ? getEffectiveAbilityId(attacker) : undefined,
          )
        : false;
  return !bypass;
}

export interface ResolveTargetSecondaryEffectsInput {
  move: MoveData;
  attacker: PokemonInstance;
  target: PokemonInstance;
  targetSpecies: PokemonSpecies;
  weather?: WeatherId;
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
}

export interface ResolveTargetSecondaryEffectsResult {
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
    attacker,
    targetSpecies,
    weather,
    attackDodged = false,
    applySelfEffects = true,
    skipAttackerStatKeys,
    chanceResults,
    postMoveFlinch = false,
    postMoveTrappedRounds = 0,
    bypassSubstitute,
  } = input;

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
    attacker,
    bypassSubstitute,
  });

  const blockedBySubstitute = {
    statChanges: false,
    status: false,
    chanceEffects: false,
    volatileBadges: false,
  };

  const skipSelfSet =
    skipAttackerStatKeys && skipAttackerStatKeys.length > 0
      ? new Set(skipAttackerStatKeys)
      : null;

  const applySelfStatDelta = (stat: keyof StatModifiers, delta: number) => {
    if (!delta || !applySelfEffects) return;
    attackerStatDeltas[stat] = (attackerStatDeltas[stat] ?? 0) + delta;
    const res = applyStatChangeToChannels({
      modifiers: nextAtkMods,
      channels: nextAtkChannels,
      stat,
      delta,
      sourceLabelIt: move.nameIt,
    });
    nextAtkMods = res.modifiers;
    nextAtkChannels = res.channels;
    if (res.changed) {
      atkModsChanged = true;
    } else if (res.noteIt) {
      pushUnique(notes, `${attacker.nickname}: ${res.noteIt}`);
    }
  };

  const applyTargetStatDelta = (stat: keyof StatModifiers, delta: number) => {
    if (!delta) return;
    targetStatDeltas[stat] = (targetStatDeltas[stat] ?? 0) + delta;
    const res = applyStatChangeToChannels({
      modifiers: nextTargetMods,
      channels: nextTargetChannels,
      stat,
      delta,
      sourceLabelIt: move.nameIt,
    });
    nextTargetMods = res.modifiers;
    nextTargetChannels = res.channels;
    if (res.changed) {
      targetModsChanged = true;
    } else if (res.noteIt) {
      pushUnique(notes, `${nextTarget.nickname}: ${res.noteIt}`);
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
    } else {
      const isGrassImmuneToPowder =
        move.isPowder && targetSpecies.types.includes('Grass');
      if (isGrassImmuneToPowder) {
        pushUnique(
          notes,
          `${nextTarget.nickname} (Tipo Erba) è immune alle mosse Polvere.`,
        );
      } else {
        const stRes = inflictStatus(
          nextTarget,
          targetSpecies,
          move.guaranteedStatus,
        );
        if (stRes.blockedReason) {
          pushUnique(notes, stRes.blockedReason);
        } else if (stRes.appliedId) {
          nextTarget = stRes.updatedPokemon;
          const label = STATUS_LABELS_IT[stRes.appliedId];
          pushUnique(notes, `${nextTarget.nickname} ora ha ${label}`);
          pushUnique(compactTargetNotes, label);
        }
      }
    }
  }

  // 3. Chance-dice secondary effects
  if (chanceResults && !attackDodged) {
    for (const ch of chanceResults) {
      if (!ch.roll.triggered) continue;
      const isSelfTarget = ch.statChange?.target === 'self';
      if (!isSelfTarget && targetProtectedBySub) {
        blockedBySubstitute.chanceEffects = true;
        pushUnique(
          notes,
          `Il Sostituto di ${nextTarget.nickname} blocca l'effetto secondario.`,
        );
        pushUnique(compactTargetNotes, 'Sostituto blocca effetto');
        continue;
      }
      if (ch.status === 'flinch') {
        if (!nextTarget.flinched) {
          nextTarget = applyVolatileBadges(nextTarget, { flinched: true });
        }
        pushUnique(notes, `${nextTarget.nickname} tentenna!`);
        pushUnique(compactTargetNotes, 'Tentenna');
      } else if (ch.status) {
        const stRes = inflictStatus(nextTarget, targetSpecies, ch.status);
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
        }
      } else if (ch.statChange) {
        if (isSelfTarget) {
          applySelfStatDelta(ch.statChange.stat, ch.statChange.delta);
        } else {
          applyTargetStatDelta(ch.statChange.stat, ch.statChange.delta);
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
      nextTarget = applyVolatileBadges(nextTarget, {
        flinched: postMoveFlinch,
        trappedRounds: postMoveTrappedRounds,
      });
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
}

export interface ResolveClashContactEffectsResult {
  updatedAttacker: PokemonInstance;
  updatedDefender: PokemonInstance;
  logs: string[];
}

/**
 * Resolves contact status abilities (e.g. Statico, Corpodifuoco, Velenopunto,
 * Velentocco) when a Clash damage hit connects (`actualDamage > 0`).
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
  } = input;
  let updatedAttacker = input.attacker;
  let updatedDefender = input.defender;

  if (!move || actualDamage <= 0) {
    return { updatedAttacker, updatedDefender, logs: [] };
  }

  const contactRes = resolveContactStatusAbilities({
    move,
    attacker: updatedAttacker,
    defender: updatedDefender,
    attackerTypes: attackerSpecies.types,
    defenderTypes: defenderSpecies.types,
    ...(rng ? { rng } : {}),
  });

  if (!contactRes.isContact) {
    return { updatedAttacker, updatedDefender, logs: [] };
  }

  if (contactRes.attackerStatus) {
    const stRes = inflictStatus(
      updatedAttacker,
      attackerSpecies,
      contactRes.attackerStatus,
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
