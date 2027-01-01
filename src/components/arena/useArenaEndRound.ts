import { useRef } from 'react';
import {
  advanceTurn,
  calculateDerivedStats,
  clearMaxMoveUsedThisRound,
  getEffectiveAbilityId,
  getEffectiveTypesWithEnvironment,
  getNextActionNumberForEntry,
  getTypeEffectiveness,
  isExtremeWeather,
  processEndOfRoundStatuses,
  reconcileTransformationOnFaint,
  resolveExtremeWeatherOnSwitchOut,
  resolveGrassyTerrainAppliesToSide,
  rollEnvChallengeEndOfRound,
  rollExtremeWeatherStartOfRoundHazard,
  startNextRoundInTracker,
  tickTransformationEndOfRound,
  tickVolatileBadgesEndOfRound,
  type AbilityFieldContext,
  type ExtremeWeatherBattlefieldState,
} from '../../engine';
import { isHeldItemActive } from '../../engine/heldItems';
import {
  consumeRechargeAction,
  getPendingRechargeActions,
  resetRoundActionTrackers,
} from '../../engine/arenaActionRules';
import type { resolveBattleSides } from '../../engine/multiBattle';
import type { GameData } from '../../hooks/useGameData';
import {
  getLanguage,
  getLocalizedAbilityName,
  getLocalizedAttributeLabel,
  getLocalizedEnvChallengeLabel,
  getLocalizedScreenLabel,
  getLocalizedStatusLabel,
  getLocalizedTypeLabel,
  getLocalizedWeatherLabel,
  translate,
  useI18n,
  type TranslationKey,
  type TranslationParams,
} from '../../i18n';
import {
  applyEndOfRoundTickInArena,
  type EndRoundCommitPayload,
  type RoomLiveBattleState,
} from '../../services/roomHelpers';
import type {
  ActiveTransformation,
  ArenaState,
  BattlefieldState,
  CombatLogEntry,
  CombatantTurnEntry,
  CombatantTurnSide,
  DefenseRuleMode,
  PokemonInstance,
  PokemonSpecies,
  ScreenId,
  TurnTrackerState,
  WeatherId,
} from '../../types';
import {
  formatEndOfRoundStatusEvents,
  formatHeldBerryLog,
  formatStatusBlockedLog,
  formatTransformationFaintLog,
  formatTransformationTickLog,
  formatVolatileTickEvents,
} from './arenaLogI18n';
import { formatLocalizedTurnTrackerLog } from './arenaTurnTrackerI18n';
import { applyStatusEffect, buildBattleContext } from './battleContextHelpers';
import { resolveCombatantTransform, sanitizeTwoTurnState } from './helpers';
import type { SyncTurnTrackerUpdateParams } from './types';

export interface UseArenaEndRoundParams {
  data: GameData;
  activeArena: ArenaState;
  activeWeather: WeatherId;
  activeBattlefield: BattlefieldState;
  activeDefenseMode: DefenseRuleMode;
  activeTurnTracker: TurnTrackerState;
  activeTurnEntry: CombatantTurnEntry | null;
  canAdvanceCurrentTurn: boolean;
  trickRoomActive: boolean;
  attacker: PokemonInstance | null;
  defender: PokemonInstance | null;
  attackerRefId: string | null;
  defenderRefId: string | null;
  attackerSpecies: PokemonSpecies | undefined;
  defenderSpecies: PokemonSpecies | undefined;
  attackerMaxHp: number | undefined;
  defenderMaxHp: number | undefined;
  combatantsById: Record<string, PokemonInstance | undefined>;
  battleSides: ReturnType<typeof resolveBattleSides>;
  applyHeldBerryCheck: (
    pokemon: PokemonInstance,
    species: PokemonSpecies | undefined,
    options?: {
      opposingPokemon?: readonly (PokemonInstance | null | undefined)[];
      masterOverride?: boolean;
    },
  ) => { pokemon: PokemonInstance; logText: string | null };
  commitEndRoundUnified: (
    payload: EndRoundCommitPayload,
  ) => Promise<{ ok: boolean }>;
  mutateCombatantPokemon: (
    targetRefOrId: string,
    updater:
      | Partial<PokemonInstance>
      | ((prev: PokemonInstance) => PokemonInstance),
  ) => void;
  patchBattlefield: (patch: Partial<BattlefieldState>) => void;
  patchLiveBattle: (patch: Partial<RoomLiveBattleState>) => void;
  buildHpByRefId: (overrides?: Record<string, number>) => Record<string, number>;
  syncTurnTrackerUpdate: (params: SyncTurnTrackerUpdateParams) => void;
  resolveCombatantByRef: (refId: string | null) => PokemonInstance | null;
  logCombatEvent: (kind: CombatLogEntry['kind'], text: string) => void;
  onResetForNewRound: () => void;
  onResetForTurnAdvance: () => void;
}

export async function executeArenaEndRound(params: UseArenaEndRoundParams): Promise<void> {
  const {
    data,
    activeArena,
    activeWeather,
    activeBattlefield,
    activeDefenseMode,
    activeTurnTracker,
    trickRoomActive,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    attackerMaxHp,
    defenderMaxHp,
    combatantsById,
    battleSides,
    applyHeldBerryCheck,
    commitEndRoundUnified,
    buildHpByRefId,
    onResetForNewRound,
  } = params;

  const lang = getLanguage();
  const t = (key: TranslationKey, values?: TranslationParams) =>
    translate(key, values, lang);
  const messages: string[] = [];
  const activeEnv = activeBattlefield.envChallenge ?? 'none';
  const postRoundHpOverrides: Record<string, number> = {};
  const updatedPokemons: PokemonInstance[] = [];

  const allySideIdSet = new Set<string>([
    ...battleSides.allySideIds,
    ...(activeBattlefield.allySideIds ?? []),
    ...(attackerRefId ? [attackerRefId] : []),
  ]);
  const foeSideIdSet = new Set<string>([
    ...battleSides.foeSideIds,
    ...(activeBattlefield.foeSideIds ?? []),
    ...(defenderRefId && defenderRefId !== attackerRefId ? [defenderRefId] : []),
  ]);
  const collectSidePokemons = (
    idSet: ReadonlySet<string>,
    primaryRefId: string | null,
    primaryMon: PokemonInstance | null,
  ): PokemonInstance[] => {
    const out: PokemonInstance[] = [];
    const seen = new Set<string>();
    const addMon = (mon?: PokemonInstance | null) => {
      if (!mon || mon.currentHp <= 0 || seen.has(mon.instanceId)) return;
      seen.add(mon.instanceId);
      out.push(mon);
    };
    if (primaryRefId && primaryMon) addMon(primaryMon);
    for (const id of idSet) {
      addMon(combatantsById[id]);
    }
    return out;
  };
  const allyActivePokemons = collectSidePokemons(
    allySideIdSet,
    attackerRefId,
    attacker,
  );
  const foeActivePokemons = collectSidePokemons(
    foeSideIdSet,
    defenderRefId,
    defender && defenderRefId !== attackerRefId ? defender : null,
  );
  const allActivePokemons: PokemonInstance[] = [
    ...allyActivePokemons,
    ...foeActivePokemons.filter(
      (f) => !allyActivePokemons.some((a) => a.instanceId === f.instanceId),
    ),
  ];

  const eor = applyEndOfRoundTickInArena({
        arena: activeArena,
        weather: activeWeather,
        attacker: attacker ?? undefined,
        defender:
          defender && defenderRefId !== attackerRefId ? defender : undefined,
        attackerSpecies,
        defenderSpecies,
        attackerMaxHp,
        defenderMaxHp,
        defenseMode: activeDefenseMode,
        attackerTransform: activeBattlefield.attackerTransform,
        defenderTransform: activeBattlefield.defenderTransform,
        itemsMap: data.itemsMap,
        activePokemon: allActivePokemons,
        attackerOpponents: foeActivePokemons,
        defenderOpponents: allyActivePokemons,
        advanceRound: false,
      });
      messages.push(...eor.events);

      const prevAtkDex = activeArena.attackerModifiers.dexterity ?? 0;
      const nextAtkDex = eor.nextArena.attackerModifiers.dexterity ?? 0;
      const attackerDexterityDelta =
        nextAtkDex !== prevAtkDex ? nextAtkDex - prevAtkDex : undefined;
      const prevDefDex = activeArena.defenderModifiers.dexterity ?? 0;
      const nextDefDex = eor.nextArena.defenderModifiers.dexterity ?? 0;
      const defenderDexterityDelta =
        nextDefDex !== prevDefDex ? nextDefDex - prevDefDex : undefined;

      const applyEndOfRoundSlotExtras = (
        mon: PokemonInstance,
        sp: PokemonSpecies,
        _derivedMaxHp: number | undefined,
        slotTransform?: ActiveTransformation | null,
        slotContext?: {
          allies?: readonly PokemonInstance[];
          opponents?: readonly PokemonInstance[];
        },
      ): PokemonInstance => {
        let updated = mon;
        const slotFieldContext: AbilityFieldContext | undefined =
          (slotContext?.allies?.length ?? 0) > 0 ||
          (slotContext?.opponents?.length ?? 0) > 0
            ? {
                allies: slotContext?.allies,
                opponents: slotContext?.opponents,
                weather: activeWeather,
              }
            : undefined;
        if (activeEnv !== 'none') {
          const envRes = rollEnvChallengeEndOfRound(
            updated,
            sp,
            activeEnv,
            undefined,
            {
              activeTransform: slotTransform ?? undefined,
              weather: activeWeather,
              fieldContext: slotFieldContext,
            },
          );
          if (envRes.nextUnderwaterRounds !== undefined) {
            updated = {
              ...updated,
              underwaterRounds: envRes.nextUnderwaterRounds,
            };
          }
          const envLabel = getLocalizedEnvChallengeLabel(activeEnv, lang);
          if (envRes.triggered) {
            if (envRes.statusToApply) {
              const st = applyStatusEffect(
                updated,
                sp,
                envRes.statusToApply,
                buildBattleContext({
                  terrain: activeBattlefield.terrain,
                  weather: activeWeather,
                  activeTransform: slotTransform,
                  itemsMap: data.itemsMap,
                  fieldContext: slotFieldContext,
                }),
              );
              if (!st.blockedReason) {
                updated = st.updatedPokemon;
                if (envRes.summaryIt) {
                  messages.push(
                    lang === 'it'
                      ? envRes.summaryIt
                      : t('arena.endRound.envStatusApplied', {
                          env: envLabel,
                          name: updated.nickname,
                          status: getLocalizedStatusLabel(
                            envRes.statusToApply,
                            lang,
                          ),
                        }),
                  );
                }
              } else {
                messages.push(
                  formatStatusBlockedLog({
                    pokemon: updated,
                    species: sp,
                    statusId: envRes.statusToApply,
                    blockedReason: st.blockedReason,
                    terrain: activeBattlefield.terrain,
                    activeTransform: slotTransform,
                    lang,
                    t,
                  }),
                );
              }
            } else if (envRes.faintImmediately) {
              updated = {
                ...updated,
                currentHp: 0,
              };
              if (envRes.summaryIt) {
                messages.push(
                  lang === 'it'
                    ? envRes.summaryIt
                    : t('arena.endRound.envFainted', {
                        env: envLabel,
                        name: updated.nickname,
                      }),
                );
              }
            } else if ((envRes.damageToApply ?? 0) > 0) {
              updated = {
                ...updated,
                currentHp: Math.max(
                  0,
                  updated.currentHp - (envRes.damageToApply ?? 0),
                ),
              };
              if (envRes.summaryIt) {
                messages.push(
                  lang === 'it'
                    ? envRes.summaryIt
                    : t('arena.endRound.envDamage', {
                        env: envLabel,
                        name: updated.nickname,
                        damage: envRes.damageToApply ?? 0,
                      }),
                );
              }
            }
          } else if (envRes.summaryIt) {
            messages.push(
              lang === 'it'
                ? envRes.summaryIt
                : t('arena.endRound.envResisted', {
                    env: envLabel,
                    name: updated.nickname,
                  }),
            );
          }
        }
        const beforeVolatile = updated;
        const volTick = tickVolatileBadgesEndOfRound(beforeVolatile);
        updated = volTick.updatedPokemon;
        messages.push(
          ...formatVolatileTickEvents({
            before: beforeVolatile,
            after: updated,
            eventsIt: volTick.events,
            lang,
            t,
          }),
        );

        const beforeBerry = updated;
        const berry = applyHeldBerryCheck(beforeBerry, sp, {
          opposingPokemon: slotContext?.opponents,
        });
        updated = berry.pokemon;
        const formattedBerryLog = formatHeldBerryLog({
          before: beforeBerry,
          after: updated,
          logTextIt: berry.logText,
          itemsMap: data.itemsMap,
          lang,
          t,
        });
        if (formattedBerryLog) messages.push(formattedBerryLog);

        return updated;
      };

      let finalAttacker: PokemonInstance | null = eor.updatedAttacker ?? null;
      if (finalAttacker && attackerRefId && attackerSpecies) {
        finalAttacker = applyEndOfRoundSlotExtras(
          finalAttacker,
          attackerSpecies,
          attackerMaxHp,
          activeBattlefield.attackerTransform,
          {
            allies: allyActivePokemons.filter(
              (m) => m.instanceId !== finalAttacker!.instanceId,
            ),
            opponents: foeActivePokemons,
          },
        );
      }

      let finalDefender: PokemonInstance | null = eor.updatedDefender ?? null;
      if (
        finalDefender &&
        defenderRefId &&
        defenderSpecies &&
        defenderRefId !== attackerRefId
      ) {
        finalDefender = applyEndOfRoundSlotExtras(
          finalDefender,
          defenderSpecies,
          defenderMaxHp,
          activeBattlefield.defenderTransform,
          {
            allies: foeActivePokemons.filter(
              (m) => m.instanceId !== finalDefender!.instanceId,
            ),
            opponents: allyActivePokemons,
          },
        );
      }

      // Tick Weather, Terrain, Tailwind & Screen round counters
      const bfPatch: Partial<BattlefieldState> = {};
      if ((activeBattlefield.activeRedirections?.length ?? 0) > 0) {
        bfPatch.activeRedirections = [];
      }
      const prevAtkTw = activeBattlefield.attackerTailwindRounds ?? 0;
      const prevDefTw = activeBattlefield.defenderTailwindRounds ?? 0;
      const nextAtkTw = eor.nextArena.battlefield?.attackerTailwindRounds ?? 0;
      const nextDefTw = eor.nextArena.battlefield?.defenderTailwindRounds ?? 0;
      if (nextAtkTw !== prevAtkTw) {
        bfPatch.attackerTailwindRounds = nextAtkTw;
        if (nextAtkTw === 0) {
          messages.push(
            t('arena.endRound.tailwindFades', {
              side: t('arena.endRound.sideAttacker'),
            }),
          );
        }
      }
      if (nextDefTw !== prevDefTw) {
        bfPatch.defenderTailwindRounds = nextDefTw;
        if (nextDefTw === 0) {
          messages.push(
            t('arena.endRound.tailwindFades', {
              side: t('arena.endRound.sideDefender'),
            }),
          );
        }
      }
      const currentWeatherRounds = Math.max(
        0,
        Math.floor(activeBattlefield.weatherRoundsLeft ?? 0),
      );
      const currentTerrainRounds = Math.max(
        0,
        Math.floor(activeBattlefield.terrainRoundsLeft ?? 0),
      );
      const currentScreenTimers: Record<
        'attacker' | 'defender',
        Partial<Record<ScreenId, number>>
      > = {
        attacker: { ...(activeBattlefield.screenRoundsLeft?.attacker ?? {}) },
        defender: { ...(activeBattlefield.screenRoundsLeft?.defender ?? {}) },
      };

      let weatherForNextRound: WeatherId = activeWeather;
      let weatherUpdate: WeatherId | undefined;
      if (currentWeatherRounds > 0) {
        const nextW = currentWeatherRounds - 1;
        bfPatch.weatherRoundsLeft = nextW;
        if (nextW === 0 && activeWeather !== 'none') {
          weatherUpdate = 'none';
          weatherForNextRound = 'none';
          messages.push(t('arena.endRound.weatherNormal'));
        }
      }
      if (currentTerrainRounds > 0) {
        const nextT = currentTerrainRounds - 1;
        bfPatch.terrainRoundsLeft = nextT;
        if (nextT === 0 && activeBattlefield.terrain !== 'none') {
          bfPatch.terrain = 'none';
          bfPatch.grassyTerrainOwnerSide = undefined;
          messages.push(t('arena.endRound.terrainFades'));
        }
      }
      const nextScreenTimers: Record<
        'attacker' | 'defender',
        Partial<Record<ScreenId, number>>
      > = { attacker: {}, defender: {} };
      const expiredAttackerScreens: ScreenId[] = [];
      const expiredDefenderScreens: ScreenId[] = [];
      let hadTrackedScreenTimers = false;
      for (const [scKey, rounds] of Object.entries(currentScreenTimers.attacker)) {
        const sc = scKey as ScreenId;
        hadTrackedScreenTimers = true;
        if (typeof rounds === 'number' && rounds > 0) {
          if (rounds - 1 <= 0) {
            expiredAttackerScreens.push(sc);
          } else {
            nextScreenTimers.attacker[sc] = rounds - 1;
          }
        }
      }
      for (const [scKey, rounds] of Object.entries(currentScreenTimers.defender)) {
        const sc = scKey as ScreenId;
        hadTrackedScreenTimers = true;
        if (typeof rounds === 'number' && rounds > 0) {
          if (rounds - 1 <= 0) {
            expiredDefenderScreens.push(sc);
          } else {
            nextScreenTimers.defender[sc] = rounds - 1;
          }
        }
      }
      if (hadTrackedScreenTimers) {
        bfPatch.screenRoundsLeft = nextScreenTimers;
      }
      if (expiredAttackerScreens.length > 0) {
        bfPatch.attackerScreens = activeBattlefield.attackerScreens.filter(
          (sc) => !expiredAttackerScreens.includes(sc),
        );
        messages.push(
          ...expiredAttackerScreens.map((sc) =>
            t('arena.endRound.screenFades', {
              screen: getLocalizedScreenLabel(sc, lang),
              side: t('arena.endRound.sideAttacker'),
            }),
          ),
        );
      }
      if (expiredDefenderScreens.length > 0) {
        bfPatch.defenderScreens = activeBattlefield.defenderScreens.filter(
          (sc) => !expiredDefenderScreens.includes(sc),
        );
        messages.push(
          ...expiredDefenderScreens.map((sc) =>
            t('arena.endRound.screenFades', {
              screen: getLocalizedScreenLabel(sc, lang),
              side: t('arena.endRound.sideDefender'),
            }),
          ),
        );
      }

      // Tick Dynamax / Gigamax round counters
      const transformsByRefIdUpdate: Record<string, ActiveTransformation | null> = {
        ...(activeBattlefield.transformsByRefId ?? {}),
      };
      let transformsByRefIdChanged = false;
      if (
        finalAttacker &&
        attackerRefId &&
        attackerSpecies &&
        activeBattlefield.attackerTransform
      ) {
        if (finalAttacker.currentHp <= 0) {
          const faintRes = reconcileTransformationOnFaint(
            finalAttacker,
            attackerSpecies,
            activeDefenseMode,
            activeBattlefield.attackerTransform,
          );
          if (faintRes.changed) {
            const faintMsg = formatTransformationFaintLog({
              pokemonName: finalAttacker.nickname,
              endedMaxKind: faintRes.endedMaxKind,
              eventIt: faintRes.eventIt,
              lang,
              t,
            });
            if (faintMsg) messages.push(faintMsg);
            if (faintRes.removeFromMap) {
              bfPatch.attackerTransform = undefined;
              delete transformsByRefIdUpdate[attackerRefId];
              transformsByRefIdChanged = true;
            }
            if (faintRes.updatedPokemon !== finalAttacker) {
              finalAttacker = faintRes.updatedPokemon;
            }
          }
        } else {
          const tRes = tickTransformationEndOfRound(
            finalAttacker,
            attackerSpecies,
            activeDefenseMode,
            activeBattlefield.attackerTransform,
          );
          if (tRes.eventIt) {
            const tickMsg = formatTransformationTickLog({
              pokemonName: finalAttacker.nickname,
              prevKind: activeBattlefield.attackerTransform.kind,
              nextTransform: tRes.transform,
              eventIt: tRes.eventIt,
              lang,
              t,
            });
            if (tickMsg) messages.push(tickMsg);
            bfPatch.attackerTransform = tRes.transform;
            transformsByRefIdUpdate[attackerRefId] = tRes.transform;
            transformsByRefIdChanged = true;
            if (tRes.updatedPokemon !== finalAttacker) {
              finalAttacker = tRes.updatedPokemon;
            }
          } else if (activeBattlefield.attackerTransform.maxMoveUsedThisRound) {
            const cleared = clearMaxMoveUsedThisRound(
              activeBattlefield.attackerTransform,
            );
            bfPatch.attackerTransform = cleared;
            transformsByRefIdUpdate[attackerRefId] = cleared;
            transformsByRefIdChanged = true;
          }
        }
      }
      if (
        finalDefender &&
        defenderRefId &&
        defenderSpecies &&
        defenderRefId !== attackerRefId &&
        activeBattlefield.defenderTransform
      ) {
        if (finalDefender.currentHp <= 0) {
          const faintRes = reconcileTransformationOnFaint(
            finalDefender,
            defenderSpecies,
            activeDefenseMode,
            activeBattlefield.defenderTransform,
          );
          if (faintRes.changed) {
            const faintMsg = formatTransformationFaintLog({
              pokemonName: finalDefender.nickname,
              endedMaxKind: faintRes.endedMaxKind,
              eventIt: faintRes.eventIt,
              lang,
              t,
            });
            if (faintMsg) messages.push(faintMsg);
            if (faintRes.removeFromMap) {
              bfPatch.defenderTransform = undefined;
              delete transformsByRefIdUpdate[defenderRefId];
              transformsByRefIdChanged = true;
            }
            if (faintRes.updatedPokemon !== finalDefender) {
              finalDefender = faintRes.updatedPokemon;
            }
          }
        } else {
          const tRes = tickTransformationEndOfRound(
            finalDefender,
            defenderSpecies,
            activeDefenseMode,
            activeBattlefield.defenderTransform,
          );
          if (tRes.eventIt) {
            const tickMsg = formatTransformationTickLog({
              pokemonName: finalDefender.nickname,
              prevKind: activeBattlefield.defenderTransform.kind,
              nextTransform: tRes.transform,
              eventIt: tRes.eventIt,
              lang,
              t,
            });
            if (tickMsg) messages.push(tickMsg);
            bfPatch.defenderTransform = tRes.transform;
            transformsByRefIdUpdate[defenderRefId] = tRes.transform;
            transformsByRefIdChanged = true;
            if (tRes.updatedPokemon !== finalDefender) {
              finalDefender = tRes.updatedPokemon;
            }
          } else if (activeBattlefield.defenderTransform.maxMoveUsedThisRound) {
            const cleared = clearMaxMoveUsedThisRound(
              activeBattlefield.defenderTransform,
            );
            bfPatch.defenderTransform = cleared;
            transformsByRefIdUpdate[defenderRefId] = cleared;
            transformsByRefIdChanged = true;
          }
        }
      }

      const clearRoundStanceLock = (mon: PokemonInstance): PokemonInstance => {
        if (mon.stanceLockedRound === undefined) return mon;
        const next = { ...mon };
        delete next.stanceLockedRound;
        return next;
      };

      // Corebook v3.0 [p. 564, 572, 593]: Clear extreme weather if its owner fainted at end of round
      const checkExtremeWeatherAfterFaint = (
        faintedMon: PokemonInstance,
        faintedRefId: string,
        remainingLiving: readonly PokemonInstance[],
      ) => {
        if (!isExtremeWeather(weatherForNextRound)) return;
        const bfOwner = (activeBattlefield as ExtremeWeatherBattlefieldState)
          .extremeWeatherOwnerId;
        const ewRes = resolveExtremeWeatherOnSwitchOut({
          leavingPokemon: faintedMon,
          leavingCombatantRefId: faintedRefId,
          currentWeather: weatherForNextRound,
          extremeWeatherOwnerId: bfOwner,
          remainingActivePokemons: remainingLiving,
        });
        if (ewRes.shouldClearWeather) {
          weatherUpdate = ewRes.nextWeather;
          weatherForNextRound = ewRes.nextWeather;
          bfPatch.weatherRoundsLeft = 0;
          (bfPatch as ExtremeWeatherBattlefieldState).extremeWeatherOwnerId =
            null;
          if (ewRes.logText) messages.push(ewRes.logText);
        }
      };

      const postEorLivingPrimary: PokemonInstance[] = [
        ...(finalAttacker && finalAttacker.currentHp > 0 ? [finalAttacker] : []),
        ...(finalDefender && finalDefender.currentHp > 0 ? [finalDefender] : []),
        ...allActivePokemons.filter(
          (m) =>
            m.instanceId !== finalAttacker?.instanceId &&
            m.instanceId !== finalDefender?.instanceId &&
            m.currentHp > 0,
        ),
      ];
      if (finalAttacker && attackerRefId && finalAttacker.currentHp <= 0) {
        checkExtremeWeatherAfterFaint(
          finalAttacker,
          attackerRefId,
          postEorLivingPrimary,
        );
      }
      if (
        finalDefender &&
        defenderRefId &&
        defenderRefId !== attackerRefId &&
        finalDefender.currentHp <= 0
      ) {
        checkExtremeWeatherAfterFaint(
          finalDefender,
          defenderRefId,
          postEorLivingPrimary,
        );
      }

      const applyExtremeWeatherStartOfRoundHazard = (
        mon: PokemonInstance,
        sp: PokemonSpecies | undefined,
        transform: ActiveTransformation | null | undefined,
      ): PokemonInstance => {
        if (!sp || !isExtremeWeather(weatherForNextRound) || mon.currentHp <= 0) {
          return mon;
        }
        const baseTypes =
          transform?.kind === 'terastallize' && transform.teraType
            ? [transform.teraType]
            : sp.types;
        const effectiveTypes = getEffectiveTypesWithEnvironment(
          baseTypes,
          activeEnv,
        );
        const hazardRes = rollExtremeWeatherStartOfRoundHazard(
          weatherForNextRound,
          mon,
          effectiveTypes,
          Math.random,
          {
            activePokemon: postEorLivingPrimary,
            itemsMap: data.itemsMap,
          },
        );
        const formatHazardSummary = (): string | null => {
          if (!hazardRes.summaryIt) return null;
          if (lang === 'it') return hazardRes.summaryIt;
          const icon =
            weatherForNextRound === 'harsh-sunlight'
              ? '☀️'
              : weatherForNextRound === 'heavy-rain'
                ? '⛈️'
                : '🌪️';
          const weatherLabel = getLocalizedWeatherLabel(
            weatherForNextRound,
            lang,
          );
          const statLabel = getLocalizedAttributeLabel(
            hazardRes.statChecked ?? 'vitality',
            lang,
          );
          const pool = hazardRes.statValue ?? 0;
          const successes = hazardRes.diceRoll?.successes ?? 0;
          if (!hazardRes.triggered || hazardRes.damage <= 0) {
            return t('arena.endRound.extremeWeatherResisted', {
              icon,
              weather: weatherLabel,
              name: mon.nickname,
              stat: statLabel,
              pool,
              successes,
            });
          }
          const dmgTypeLabel =
            hazardRes.damageType === 'Fire' || hazardRes.damageType === 'Water'
              ? getLocalizedTypeLabel(hazardRes.damageType, lang)
              : t('arena.endRound.neutralDamageType');
          return t('arena.endRound.extremeWeatherHit', {
            icon,
            weather: weatherLabel,
            name: mon.nickname,
            stat: statLabel,
            pool,
            successes,
            damage: hazardRes.damage,
            type: dmgTypeLabel,
          });
        };
        const localizeAbilityLabel = (
          abilityId: string,
          fallbackEn: string,
          fallbackIt: string,
        ): string =>
          getLocalizedAbilityName(
            data.abilitiesMap?.[abilityId] ?? {
              id: abilityId,
              name: fallbackEn,
              nameIt: fallbackIt,
            },
            lang,
          );
        const localizeEffectivenessLabel = (eff: {
          immune: boolean;
          modifier: number;
          labelIt: string;
        }): string => {
          if (lang === 'it') return eff.labelIt;
          if (eff.immune) return t('arena.endRound.effImmune');
          if (eff.modifier > 0) {
            return t('arena.endRound.effSuperEffective', { mod: eff.modifier });
          }
          if (eff.modifier < 0) {
            return t('arena.endRound.effNotVeryEffective', {
              mod: eff.modifier,
            });
          }
          return t('arena.endRound.effNeutral');
        };
        if (hazardRes.damage <= 0) {
          const summary = formatHazardSummary();
          if (summary) {
            messages.push(summary);
          }
          return mon;
        }

        if (
          hazardRes.damageType === 'Fire' ||
          hazardRes.damageType === 'Water'
        ) {
          const hazardFieldCtx: AbilityFieldContext = {
            opponents: postEorLivingPrimary.filter(
              (other) => other.instanceId !== mon.instanceId,
            ),
            weather: weatherForNextRound,
          };
          const monAb = getEffectiveAbilityId(mon, hazardFieldCtx);
          const eff = getTypeEffectiveness(
            hazardRes.damageType,
            effectiveTypes,
            data.typeChart,
            monAb,
            isHeldItemActive(mon) ? mon.heldItem : undefined,
            weatherForNextRound,
            false,
            {
              subject: mon,
              activePokemon: postEorLivingPrimary,
              itemsMap: data.itemsMap,
            },
          );
          if (eff.immune) {
            if (
              hazardRes.damageType === 'Water' &&
              (monAb === 'water-absorb' || monAb === 'dry-skin')
            ) {
              const maxHp = calculateDerivedStats(
                mon,
                sp,
                activeDefenseMode,
                undefined,
                {
                  weather: weatherForNextRound,
                  terrain: activeBattlefield.terrain,
                  activeTransform: transform ?? undefined,
                },
              ).maxHp;
              const nextHp = Math.min(maxHp, mon.currentHp + 1);
              const abLabel =
                monAb === 'water-absorb'
                  ? localizeAbilityLabel(
                      'water-absorb',
                      'Water Absorb',
                      'Assorbacqua',
                    )
                  : localizeAbilityLabel('dry-skin', 'Dry Skin', 'Pellearsa');
              messages.push(
                t(
                  nextHp > mon.currentHp
                    ? 'arena.endRound.extremeWeatherAbsorbHeal'
                    : 'arena.endRound.extremeWeatherAbsorb',
                  {
                    name: mon.nickname,
                    type: getLocalizedTypeLabel('Water', lang),
                    weather: getLocalizedWeatherLabel('heavy-rain', lang),
                    ability: abLabel,
                  },
                ),
              );
              return nextHp !== mon.currentHp
                ? { ...mon, currentHp: nextHp }
                : mon;
            }
            const abNote =
              monAb === 'flash-fire'
                ? localizeAbilityLabel('flash-fire', 'Flash Fire', 'Fuocardore')
                : monAb === 'storm-drain'
                  ? localizeAbilityLabel(
                      'storm-drain',
                      'Storm Drain',
                      'Acquascolo',
                    )
                  : localizeEffectivenessLabel(eff);
            messages.push(
              t('arena.endRound.extremeWeatherImmune', {
                name: mon.nickname,
                type: getLocalizedTypeLabel(hazardRes.damageType, lang),
                note: abNote,
              }),
            );
            return mon;
          }
          const drySkinFireExtra =
            hazardRes.damageType === 'Fire' && monAb === 'dry-skin' ? 1 : 0;
          const finalDmg = Math.max(
            0,
            hazardRes.damage + eff.modifier + drySkinFireExtra,
          );
          const hazardSummary = formatHazardSummary();
          if (hazardSummary) {
            const detail = `${localizeEffectivenessLabel(eff)}${
              drySkinFireExtra > 0
                ? t('arena.endRound.drySkinExtra', {
                    ability: localizeAbilityLabel(
                      'dry-skin',
                      'Dry Skin',
                      'Pellearsa',
                    ),
                  })
                : ''
            }`;
            const effSuffix =
              finalDmg !== hazardRes.damage
                ? t('arena.endRound.extremeWeatherEffectiveDamage', {
                    damage: finalDmg,
                    detail,
                  })
                : '';
            messages.push(`${hazardSummary}${effSuffix}`);
          }
          if (finalDmg > 0) {
            return {
              ...mon,
              currentHp: Math.max(0, mon.currentHp - finalDmg),
            };
          }
          return mon;
        }

        const fallbackSummary = formatHazardSummary();
        if (fallbackSummary) {
          messages.push(fallbackSummary);
        }
        return {
          ...mon,
          currentHp: Math.max(0, mon.currentHp - hazardRes.damage),
        };
      };

      if (finalAttacker && attackerRefId) {
        finalAttacker = applyExtremeWeatherStartOfRoundHazard(
          finalAttacker,
          attackerSpecies,
          bfPatch.attackerTransform !== undefined
            ? bfPatch.attackerTransform
            : activeBattlefield.attackerTransform,
        );
        finalAttacker = sanitizeTwoTurnState(finalAttacker);
        finalAttacker = clearRoundStanceLock(
          resetRoundActionTrackers(finalAttacker),
        );
        postRoundHpOverrides[attackerRefId] = finalAttacker.currentHp;
        updatedPokemons.push(finalAttacker);
      }
      if (finalDefender && defenderRefId && defenderRefId !== attackerRefId) {
        finalDefender = applyExtremeWeatherStartOfRoundHazard(
          finalDefender,
          defenderSpecies,
          bfPatch.defenderTransform !== undefined
            ? bfPatch.defenderTransform
            : activeBattlefield.defenderTransform,
        );
        finalDefender = sanitizeTwoTurnState(finalDefender);
        finalDefender = clearRoundStanceLock(
          resetRoundActionTrackers(finalDefender),
        );
        postRoundHpOverrides[defenderRefId] = finalDefender.currentHp;
        updatedPokemons.push(finalDefender);
      }

      // Tick full end-of-round pipeline on ALL extra active slots (2v2 / Horde slots 3-5)
      const allSlotIds = new Set<string>(battleSides.allActiveIds);
      for (const id of activeBattlefield.allySideIds ?? []) {
        if (id) allSlotIds.add(id);
      }
      for (const id of activeBattlefield.foeSideIds ?? []) {
        if (id) allSlotIds.add(id);
      }
      for (const refId of allSlotIds) {
        if (refId === attackerRefId || refId === defenderRefId) continue;
        const extraMon = combatantsById[refId];
        if (!extraMon) continue;
        const extraSp = data.speciesMap[extraMon.speciesId];
        const extraTransform = resolveCombatantTransform({
          battlefield: activeBattlefield,
          refId,
          attackerRefId,
          defenderRefId,
        });
        if (extraMon.currentHp <= 0) {
          const faintRes = reconcileTransformationOnFaint(
            extraMon,
            extraSp,
            activeDefenseMode,
            extraTransform,
          );
          if (faintRes.changed) {
            const faintMsg = formatTransformationFaintLog({
              pokemonName: extraMon.nickname,
              endedMaxKind: faintRes.endedMaxKind,
              eventIt: faintRes.eventIt,
              lang,
              t,
            });
            if (faintMsg) messages.push(faintMsg);
            if (faintRes.removeFromMap) {
              delete transformsByRefIdUpdate[refId];
              transformsByRefIdChanged = true;
            }
            if (faintRes.updatedPokemon !== extraMon) {
              postRoundHpOverrides[refId] = faintRes.updatedPokemon.currentHp;
              updatedPokemons.push(faintRes.updatedPokemon);
            }
          }
          continue;
        }
        const isExtraAlly = allySideIdSet.has(refId);
        const extraOpponents = isExtraAlly
          ? foeActivePokemons
          : allyActivePokemons;
        const extraAllies = (
          isExtraAlly ? allyActivePokemons : foeActivePokemons
        ).filter((m) => m.instanceId !== extraMon.instanceId);
        const extraRes = processEndOfRoundStatuses(
          extraMon,
          extraSp,
          activeDefenseMode,
          {
            weather: activeWeather,
            terrain: activeBattlefield.terrain,
            grassyTerrainAppliesToSide: resolveGrassyTerrainAppliesToSide(
              activeBattlefield,
              isExtraAlly ? 'attacker' : 'defender',
            ),
            activeTransform: extraTransform,
            itemsMap: data.itemsMap,
            activePokemon: allActivePokemons,
            opposingPokemon: extraOpponents,
          },
        );
        const {
          lastDamageTakenThisRound: _droppedDmg,
          ...restExtra
        } = extraRes.updatedPokemon;
        void _droppedDmg;
        let nextExtra: PokemonInstance = clearRoundStanceLock(
          resetRoundActionTrackers({
            ...restExtra,
            ...(extraRes.perishSongFainted ? { currentHp: 0 } : {}),
          }),
        );
        if (extraRes.events.length > 0) {
          messages.push(
            ...formatEndOfRoundStatusEvents({
              before: extraMon,
              res: extraRes,
              lang,
              t,
            }),
          );
        }
        if (extraSp) {
          const extraDerived = calculateDerivedStats(
            nextExtra,
            extraSp,
            activeDefenseMode,
            undefined,
            {
              weather: activeWeather,
              terrain: activeBattlefield.terrain,
              activeTransform: extraTransform,
            },
          );
          nextExtra = applyEndOfRoundSlotExtras(
            nextExtra,
            extraSp,
            extraDerived.maxHp,
            extraTransform,
            {
              allies: extraAllies,
              opponents: extraOpponents,
            },
          );
          if (extraTransform) {
            if (nextExtra.currentHp <= 0) {
              const faintRes = reconcileTransformationOnFaint(
                nextExtra,
                extraSp,
                activeDefenseMode,
                extraTransform,
              );
              if (faintRes.changed) {
                const faintMsg = formatTransformationFaintLog({
                  pokemonName: nextExtra.nickname,
                  endedMaxKind: faintRes.endedMaxKind,
                  eventIt: faintRes.eventIt,
                  lang,
                  t,
                });
                if (faintMsg) messages.push(faintMsg);
                if (faintRes.removeFromMap) {
                  delete transformsByRefIdUpdate[refId];
                  transformsByRefIdChanged = true;
                }
                if (faintRes.updatedPokemon !== nextExtra) {
                  nextExtra = faintRes.updatedPokemon;
                }
              }
            } else {
              const tRes = tickTransformationEndOfRound(
                nextExtra,
                extraSp,
                activeDefenseMode,
                extraTransform,
              );
              if (tRes.eventIt) {
                const tickMsg = formatTransformationTickLog({
                  pokemonName: nextExtra.nickname,
                  prevKind: extraTransform.kind,
                  nextTransform: tRes.transform,
                  eventIt: tRes.eventIt,
                  lang,
                  t,
                });
                if (tickMsg) messages.push(tickMsg);
                transformsByRefIdUpdate[refId] = tRes.transform;
                transformsByRefIdChanged = true;
                if (tRes.updatedPokemon !== nextExtra) {
                  nextExtra = tRes.updatedPokemon;
                }
              } else if (extraTransform.maxMoveUsedThisRound) {
                transformsByRefIdUpdate[refId] =
                  clearMaxMoveUsedThisRound(extraTransform);
                transformsByRefIdChanged = true;
              }
            }
          }
        }
        if (nextExtra.currentHp <= 0) {
          checkExtremeWeatherAfterFaint(
            nextExtra,
            refId,
            postEorLivingPrimary.filter(
              (m) => m.instanceId !== nextExtra.instanceId,
            ),
          );
        }
        nextExtra = applyExtremeWeatherStartOfRoundHazard(
          nextExtra,
          extraSp,
          transformsByRefIdUpdate[refId],
        );
        nextExtra = sanitizeTwoTurnState(nextExtra);
        postRoundHpOverrides[refId] = nextExtra.currentHp;
        updatedPokemons.push(nextExtra);
      }
      if (transformsByRefIdChanged) {
        bfPatch.transformsByRefId = transformsByRefIdUpdate;
      }

      const nextRound = activeArena.round + 1;
      const liveBattleReset: Partial<RoomLiveBattleState> = {
        accuracyResult: null,
        reactionResult: null,
        damageResult: null,
        damageApplied: false,
        effectsApplied: false,
        hitResolved: false,
      };

      let commitPayload: EndRoundCommitPayload;
      if (activeTurnTracker.active) {
        const postHpMap = buildHpByRefId(postRoundHpOverrides);
        const nextTracker = startNextRoundInTracker(activeTurnTracker, postHpMap, {
          nextRound,
          trickRoomActive,
        });
        const firstAliveRefId = nextTracker.activeTurnRefId;
        const firstAliveEntry = nextTracker.entries.find(
          (e) => e.refId === firstAliveRefId,
        );
        let suggestedDefenderId: string | undefined;
        if (firstAliveEntry) {
          const otherSide: CombatantTurnSide =
            firstAliveEntry.side === 'players' ? 'foes' : 'players';
          const aliveOpponents = nextTracker.entries.filter(
            (e) =>
              e.entityKind !== 'trainer' &&
              e.side === otherSide &&
              (postHpMap[e.refId] ?? 0) > 0,
          );
          if (aliveOpponents.length === 1 && aliveOpponents[0]) {
            suggestedDefenderId = aliveOpponents[0].refId;
          }
        }

        const roundLogText = `${formatLocalizedTurnTrackerLog(
          {
            event: 'next_round',
            round: nextRound,
            actorName: firstAliveEntry?.displayName,
          },
          t,
        )}${messages.length > 0 ? ` • ${messages.join(' ')}` : ''}`;

        commitPayload = {
          ...(updatedPokemons.length > 0 ? { updatedPokemons } : {}),
          ...(attackerDexterityDelta !== undefined
            ? { attackerDexterityDelta }
            : {}),
          ...(defenderDexterityDelta !== undefined
            ? { defenderDexterityDelta }
            : {}),
          ...(Object.keys(bfPatch).length > 0
            ? { battlefieldPatch: bfPatch }
            : {}),
          ...(weatherUpdate !== undefined ? { weather: weatherUpdate } : {}),
          liveBattlePatch: liveBattleReset,
          nextRound,
          turnTracker: nextTracker,
          ...(firstAliveRefId && firstAliveEntry?.entityKind !== 'trainer'
            ? { attackerId: firstAliveRefId }
            : {}),
          ...(suggestedDefenderId ? { defenderId: suggestedDefenderId } : {}),
          attackerActionNumber: 1,
          defenderActionNumber: 1,
          clearPendingReaction: true,
          logEntry: { kind: 'round', text: roundLogText },
        };
      } else {
        commitPayload = {
          ...(updatedPokemons.length > 0 ? { updatedPokemons } : {}),
          ...(attackerDexterityDelta !== undefined
            ? { attackerDexterityDelta }
            : {}),
          ...(defenderDexterityDelta !== undefined
            ? { defenderDexterityDelta }
            : {}),
          ...(Object.keys(bfPatch).length > 0
            ? { battlefieldPatch: bfPatch }
            : {}),
          ...(weatherUpdate !== undefined ? { weather: weatherUpdate } : {}),
          liveBattlePatch: liveBattleReset,
          nextRound,
          attackerActionNumber: 1,
          defenderActionNumber: 1,
          clearPendingReaction: true,
          logEntry: {
            kind: 'round',
            text: `${t('arena.endRound.roundTransition', {
              prev: activeArena.round,
              next: nextRound,
            })}${messages.length > 0 ? ` ${messages.join(' ')}` : ''}`,
          },
        };
      }

      const commitRes = await commitEndRoundUnified(commitPayload);
      if (commitRes.ok) {
        onResetForNewRound();
      }
}

export function useArenaEndRound(params: UseArenaEndRoundParams) {
  const { t } = useI18n();
  const {
    activeBattlefield,
    activeTurnTracker,
    activeTurnEntry,
    canAdvanceCurrentTurn,
    trickRoomActive,
    attackerRefId,
    defenderRefId,
    mutateCombatantPokemon,
    patchBattlefield,
    patchLiveBattle,
    buildHpByRefId,
    syncTurnTrackerUpdate,
    resolveCombatantByRef,
    logCombatEvent,
    onResetForTurnAdvance,
  } = params;

  const endRoundInFlightRef = useRef(false);

  const handleEndRound = async () => {
    if (endRoundInFlightRef.current) return;
    endRoundInFlightRef.current = true;
    try {
      await executeArenaEndRound(params);
    } finally {
      endRoundInFlightRef.current = false;
    }
  };

  const handleCompleteTurn = () => {
    if (!activeTurnTracker.active || !canAdvanceCurrentTurn) return;
    const currentHpMap = buildHpByRefId();
    const adv = advanceTurn(activeTurnTracker, currentHpMap, {
      trickRoomActive,
    });

    if (adv.shouldEndRound) {
      handleEndRound();
      return;
    }

    if (adv.nextActiveRefId) {
      const nextEntry = adv.tracker.entries.find(
        (e) => e.refId === adv.nextActiveRefId,
      );
      const isTrainerTurn = nextEntry?.entityKind === 'trainer';
      const suggestedDefEntry = adv.autoSuggestedDefenderRefId
        ? adv.tracker.entries.find(
            (e) => e.refId === adv.autoSuggestedDefenderRefId,
          )
        : null;
      const validSuggestedDefenderId =
        !isTrainerTurn &&
        suggestedDefEntry &&
        suggestedDefEntry.entityKind !== 'trainer'
          ? adv.autoSuggestedDefenderRefId
          : undefined;
      const nextDefRefId = validSuggestedDefenderId ?? defenderRefId;
      const nextDefEntry = nextDefRefId
        ? adv.tracker.entries.find((e) => e.refId === nextDefRefId)
        : null;

      onResetForTurnAdvance();
      patchLiveBattle({
        accuracyResult: null,
        reactionResult: null,
        damageResult: null,
        damageApplied: false,
        effectsApplied: false,
        hitResolved: false,
      });

      syncTurnTrackerUpdate({
        tracker: adv.tracker,
        ...(!isTrainerTurn
          ? {
              attackerId: adv.nextActiveRefId,
              attackerActionNumber: nextEntry
                ? getNextActionNumberForEntry(nextEntry)
                : 1,
            }
          : {}),
        ...(validSuggestedDefenderId
          ? {
              defenderId: validSuggestedDefenderId,
              defenderActionNumber: nextDefEntry
                ? getNextActionNumberForEntry(nextDefEntry)
                : 1,
            }
          : {}),
        clearPendingReaction: true,
        logEntry: {
          kind: 'info',
          text: formatLocalizedTurnTrackerLog(
            {
              event: 'advance',
              actorName: nextEntry?.displayName,
              round: adv.tracker.round,
            },
            t,
          ),
        },
      });
    }
  };

  const handleConsumeBlockingStatusAndAdvance = () => {
    if (!activeTurnEntry || !canAdvanceCurrentTurn) return;
    const activePkmn = resolveCombatantByRef(activeTurnEntry.refId);
    const consumedLabels: string[] = [];

    const isAttackerSlot = activeTurnEntry.refId === attackerRefId;
    const isDefenderSlot = activeTurnEntry.refId === defenderRefId;
    const legacyRechargeFlag = Boolean(
      (isAttackerSlot && activeBattlefield.attackerMustRecharge) ||
        (isDefenderSlot && activeBattlefield.defenderMustRecharge),
    );
    const pendingRechargeCount = getPendingRechargeActions(
      activePkmn,
      legacyRechargeFlag,
    );

    let remainingRechargeAfterConsume = pendingRechargeCount;
    if (
      activePkmn?.flinched ||
      activePkmn?.chargingMove ||
      activePkmn?.outOfRange ||
      pendingRechargeCount > 0
    ) {
      if (pendingRechargeCount > 0) {
        remainingRechargeAfterConsume = Math.max(0, pendingRechargeCount - 1);
      }
      mutateCombatantPokemon(activeTurnEntry.refId, (p) => {
        let nextP: PokemonInstance = {
          ...p,
          flinched: false,
          chargingMove: null,
          outOfRange: null,
        };
        if (pendingRechargeCount > 0) {
          nextP = consumeRechargeAction(nextP, {
            legacyBattlefieldFlag: legacyRechargeFlag,
          }).updatedPokemon;
        }
        return nextP;
      });
      if (activePkmn?.flinched) {
        consumedLabels.push(t('arena.endRound.flinch'));
      }
      if (pendingRechargeCount > 0) {
        consumedLabels.push(
          remainingRechargeAfterConsume > 0
            ? t('arena.endRound.rechargeRemaining', {
                count: remainingRechargeAfterConsume,
              })
            : t('arena.endRound.recharge'),
        );
      }
    }

    const bfClear: Partial<BattlefieldState> = {};
    if (
      isAttackerSlot &&
      activeBattlefield.attackerMustRecharge &&
      remainingRechargeAfterConsume === 0
    ) {
      bfClear.attackerMustRecharge = false;
    }
    if (
      isDefenderSlot &&
      activeBattlefield.defenderMustRecharge &&
      remainingRechargeAfterConsume === 0
    ) {
      bfClear.defenderMustRecharge = false;
    }
    if (Object.keys(bfClear).length > 0) {
      patchBattlefield(bfClear);
    }

    if (consumedLabels.length > 0) {
      logCombatEvent(
        'status',
        t('arena.endRound.consumeBlockingLog', {
          name: activeTurnEntry.displayName,
          labels: consumedLabels.join(' + '),
        }),
      );
    }
    handleCompleteTurn();
  };

  return {
    handleEndRound,
    handleCompleteTurn,
    handleConsumeBlockingStatusAndAdvance,
  };
}
