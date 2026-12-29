import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useItalianFallbackLangProps } from '../../i18n';
import { CheckboxField } from '../ui/CheckboxField';
import {
  RANK_CONFIGS,
  STATUS_LABELS_IT,
  hasAbility,
  inflictStatus,
  normalizeTrainer,
  revertTransformOnPokemon,
  rollInitiative,
  rollStatusRecovery,
} from '../../engine';
import {
  applyItemToPokemon,
  formatItemStockLabel,
  hasUsableItemStock,
} from '../../engine/items';
import { applyTrainerItemToPokemon } from '../../store/useGameStore';
import { isAirBalloonActive } from '../../engine/heldItems';
import type {
  PokemonType,
  StatusAilmentId,
} from '../../types';
import {
  D6SuccessIcon,
  HpHeartIcon,
  StatusIcon,
  WillShieldIcon,
} from '../icons';
import { PokemonSprite } from '../PokemonSprite';
import { RankBadge } from '../RankBadge';
import { TypeBadge } from '../TypeBadge';
import {
  QUICK_EDIT_HP_STEPS,
  quickEditHelpers,
} from './combatantQuickEditHelpers';
import {
  MODIFIER_KEYS,
  STATUS_OPTIONS,
  formatCombatantDisplayName,
  resolveCombatantOwnerBadge,
} from './helpers';
import type { CombatantCardProps } from './masterUiTypes';
import { replaceCombatantPokemonByMode } from './useArenaDerivedState';

export function CombatantCard({
  side,
  pkmn,
  combatantRefId,
  derived,
  initRoll,
  actionNumber,
  modifiers,
  modifierChannels,
  ctx,
}: CombatantCardProps) {
  const italianFallbackLangProps = useItalianFallbackLangProps();
  const {
    data,
    trainer,
    normalizedTrainer,
    setArenaActionNumber,
    setArenaModifier,
    resetArenaModifiers,
    setRoomActionNumber,
    setRoomModifier,
    resetRoomModifiers,
    isLive,
    activeDefenseMode,
    activeArena,
    activeBattlefield,
    activeNpcRoster,
    npcByPokemonId,
    roomCombatants,
    roomCombatantByRefId,
    groupedRoomCombatants,
    groupedLocalCombatants,
    attackerRefId,
    defenderRefId,
    activeTurnTracker,
    isTrackerAutoCounting,
    inflictTargetSide,
    setInflictTargetSide,
    resolveAbilityNameIt,
    mutateCombatantPokemon,
    logCombatEvent,
    patchLiveBattle,
    applyHeldBerryCheck,
    handleSwitchCombatant,
    handleAdjustTrackerActions,
    incrementCombatantActions,
  } = ctx;

    const isAttacker = side === 'attacker';
    const [battleBagMasterOverride, setBattleBagMasterOverride] =
      useState(false);
    const normTrainer = useMemo(
      () => normalizedTrainer ?? normalizeTrainer(trainer),
      [normalizedTrainer, trainer],
    );
    const usableBagItems = useMemo(
      () =>
        data.items.filter(
          (it) =>
            it.inBattleUsable &&
            (it.category === 'healing' ||
              it.category === 'status' ||
              it.category === 'berry') &&
            hasUsableItemStock(normTrainer, it.id),
        ),
      [data.items, normTrainer],
    );
    const sp = pkmn ? data.speciesMap[pkmn.speciesId] : undefined;
    const displaySpecies = pkmn?.transformedState
      ? (data.speciesMap[pkmn.transformedState.copiedSpeciesId] ?? sp)
      : sp;
    const sideTransform = isAttacker
      ? activeBattlefield.attackerTransform
      : activeBattlefield.defenderTransform;
    const displayTypes: PokemonType[] =
      sideTransform?.kind === 'terastallize' && sideTransform.teraType
        ? [sideTransform.teraType]
        : pkmn?.transformedState?.copiedTypes?.length
          ? pkmn.transformedState.copiedTypes
          : (displaySpecies?.types ?? []);
    const origSpeciesName = pkmn?.transformedState
      ? (data.speciesMap[pkmn.transformedState.originalSpeciesId]?.name ??
        pkmn.transformedState.originalSpeciesId)
      : null;
    const pkmnTargetId = combatantRefId ?? pkmn?.instanceId ?? '';
    const [hpInputDraft, setHpInputDraft] = useState<string>(
      pkmn ? String(pkmn.currentHp) : '0',
    );
    useEffect(() => {
      if (pkmn) {
        setHpInputDraft(String(pkmn.currentHp));
      }
    }, [pkmn?.currentHp, pkmnTargetId]);
    const dynamaxExtraHp =
      typeof pkmn?.dynamaxExtraHp === 'number' && pkmn.dynamaxExtraHp > 0
        ? Math.floor(pkmn.dynamaxExtraHp)
        : 0;
    const isLegacyDynamaxHp = Boolean(
      pkmn &&
        derived &&
        typeof pkmn.dynamaxExtraHp !== 'number' &&
        pkmn.currentHp > derived.maxHp &&
        (sideTransform?.kind === 'dynamax' || sideTransform?.kind === 'gigamax'),
    );
    const effectiveMaxHp = derived
      ? derived.maxHp +
        (isLegacyDynamaxHp ? (sideTransform?.dynamaxHpBonus ?? 0) : 0)
      : 0;
    const hpPct =
      pkmn && effectiveMaxHp > 0
        ? Math.min(100, Math.max(0, Math.round((pkmn.currentHp / effectiveMaxHp) * 100)))
        : 0;
    const ownerBadge = resolveCombatantOwnerBadge({
      pkmn,
      refId: combatantRefId,
      isLive,
      roomCombatants,
      npcRoster: activeNpcRoster,
      activeNpcTrainerId: activeArena.activeNpcTrainerId,
      localTrainerName: trainer.name.trim() || 'Allenatore',
      npcByPokemonId,
      roomCombatantByRefId,
    });
    const displayName = formatCombatantDisplayName(
      pkmn,
      ownerBadge.kind === 'npc',
    );

    return (
      <div
        {...italianFallbackLangProps}
        className="space-y-3 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wide ${
                ownerBadge.kind === 'npc'
                  ? 'border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]'
                  : ownerBadge.kind === 'wild'
                    ? 'border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                    : 'border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
              }`}
            >
              {ownerBadge.kind === 'npc'
                ? `🎭 ${ownerBadge.label}`
                : ownerBadge.kind === 'wild'
                  ? '🌿 Selvatico'
                  : `👤 ${ownerBadge.label}`}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                isAttacker
                  ? 'border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                  : 'border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
              }`}
            >
              {isAttacker ? '🎯 In azione' : '⊕ Bersaglio'}
            </span>
            {pkmn?.flinched && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)]">
                <span>⚡ Tentennamento</span>
                <button
                  type="button"
                  onClick={() =>
                    mutateCombatantPokemon(pkmnTargetId, (p) => ({
                      ...p,
                      flinched: false,
                    }))
                  }
                  aria-label="Rimuovi Tentennamento"
                  className="pr-btn-compact rounded text-[var(--pr-accent-crimson-text)] hover:text-[var(--pr-text)]"
                >
                  ×
                </button>
              </span>
            )}
            {pkmn && (pkmn.trappedRounds ?? 0) > 0 && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet-text)]">
                <span>
                  ⛓️ Intrappolato (
                  {(pkmn.trappedRounds ?? 0) >= 99
                    ? 'Scena'
                    : `${pkmn.trappedRounds}R`}
                  )
                </span>
                <button
                  type="button"
                  onClick={() =>
                    mutateCombatantPokemon(pkmnTargetId, (p) => ({
                      ...p,
                      trappedRounds: 0,
                    }))
                  }
                  aria-label="Libera da Intrappolamento"
                  className="pr-btn-compact rounded text-[var(--pr-accent-violet-text)] hover:text-[var(--pr-text)]"
                >
                  ×
                </button>
              </span>
            )}
            {pkmn?.chargingMove && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)]">
                <span>⚡ Carica: {pkmn.chargingMove.moveNameIt}</span>
                <button
                  type="button"
                  onClick={() =>
                    mutateCombatantPokemon(pkmnTargetId, (p) => ({
                      ...p,
                      chargingMove: null,
                    }))
                  }
                  aria-label="Annulla carica"
                  className="pr-btn-compact rounded text-[var(--pr-accent-gold-text)] hover:text-[var(--pr-text)]"
                >
                  ×
                </button>
              </span>
            )}
            {pkmn?.outOfRange && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky-text)]">
                <span>🕳️ Fuori Tiro: {pkmn.outOfRange.moveNameIt}</span>
                <button
                  type="button"
                  onClick={() =>
                    mutateCombatantPokemon(pkmnTargetId, (p) => ({
                      ...p,
                      outOfRange: null,
                    }))
                  }
                  aria-label="Rimuovi Fuori Tiro"
                  className="pr-btn-compact rounded text-[var(--pr-accent-sky-text)] hover:text-[var(--pr-text)]"
                >
                  ×
                </button>
              </span>
            )}
            {pkmn?.choiceLockedMoveId && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet-text)]">
                <span>
                  🔒{' '}
                  {data.movesMap[pkmn.choiceLockedMoveId]?.nameIt ??
                    pkmn.choiceLockedMoveId}
                </span>
              </span>
            )}
            {pkmn?.itemKnockedOff && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)]">
                <span>🚫 Strumento rimosso</span>
                {pkmn.heldItem && (
                  <span className="line-through">
                    {data.itemsMap[pkmn.heldItem]?.nameIt ?? pkmn.heldItem}
                  </span>
                )}
              </span>
            )}
            {isAirBalloonActive(pkmn, data.itemsMap) && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky-text)]">
                🎈 Palloncino
              </span>
            )}
            {pkmn?.isSeeded && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald-text)]">
                <span>🌱 Parassiseme</span>
                <button
                  type="button"
                  onClick={() =>
                    mutateCombatantPokemon(pkmnTargetId, (p) => ({
                      ...p,
                      isSeeded: false,
                    }))
                  }
                  aria-label="Rimuovi Parassiseme"
                  className="pr-btn-compact rounded text-[var(--pr-accent-emerald-text)] hover:text-[var(--pr-text)]"
                >
                  ×
                </button>
              </span>
            )}
            {pkmn?.isCursed && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet-text)]">
                <span>👻 Maledizione</span>
                <button
                  type="button"
                  onClick={() =>
                    mutateCombatantPokemon(pkmnTargetId, (p) => ({
                      ...p,
                      isCursed: false,
                    }))
                  }
                  aria-label="Rimuovi Maledizione"
                  className="pr-btn-compact rounded text-[var(--pr-accent-violet-text)] hover:text-[var(--pr-text)]"
                >
                  ×
                </button>
              </span>
            )}
            {pkmn && hasAbility(pkmn, 'fantasmanto', 'disguise') && (
              <button
                type="button"
                onClick={() =>
                  mutateCombatantPokemon(pkmnTargetId, (p) => ({
                    ...p,
                    disguiseBroken: !p.disguiseBroken,
                  }))
                }
                title="Clicca per alternare Fantasmanto Intatto / Rotto"
                className={`pr-target-min inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                  pkmn.disguiseBroken
                    ? 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)]/70 text-[var(--pr-text-muted)]'
                    : 'border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]'
                }`}
              >
                🎭 Fantasmanto: {pkmn.disguiseBroken ? 'Rotto' : 'Intatto'}
              </button>
            )}
            {pkmn && hasAbility(pkmn, 'gelofaccia', 'ice-face') && (
              <button
                type="button"
                onClick={() =>
                  mutateCombatantPokemon(pkmnTargetId, (p) => {
                    const nextBroken = !p.iceFaceBroken;
                    return {
                      ...p,
                      iceFaceBroken: nextBroken,
                      iceFaceHp: nextBroken ? 0 : 2,
                    };
                  })
                }
                title="Clicca per alternare Gelofaccia Intatta / Rotta"
                className={`pr-target-min inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                  pkmn.iceFaceBroken
                    ? 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)]/70 text-[var(--pr-text-muted)]'
                    : 'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                }`}
              >
                🧊 Gelofaccia: {pkmn.iceFaceBroken ? 'Rotta' : 'Intatta'}
              </button>
            )}
            {pkmn && hasAbility(pkmn, 'accendilotta', 'stance-change') && (
              <button
                type="button"
                onClick={() =>
                  mutateCombatantPokemon(pkmnTargetId, (p) => ({
                    ...p,
                    bladeFormeActive: !p.bladeFormeActive,
                  }))
                }
                title="Clicca per alternare Forma Scudo / Forma Spada"
                className={`pr-target-min inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                  pkmn.bladeFormeActive
                    ? 'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/20 text-[var(--pr-accent-crimson-text)]'
                    : 'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                }`}
              >
                {pkmn.bladeFormeActive ? '⚔️ Forma Spada' : '🛡️ Forma Scudo'}
              </button>
            )}
            {pkmn?.volatileAbilityId && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-chip-teal-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-teal-text)]">
                <span>🧬 Traccia: {resolveAbilityNameIt(pkmn.volatileAbilityId)}</span>
                <button
                  type="button"
                  onClick={() =>
                    mutateCombatantPokemon(pkmnTargetId, (p) => ({
                      ...p,
                      volatileAbilityId: undefined,
                    }))
                  }
                  aria-label="Rimuovi Abilità Tracciata"
                  className="pr-btn-compact rounded text-[var(--pr-accent-teal-text)] hover:text-[var(--pr-text)]"
                >
                  ×
                </button>
              </span>
            )}
            {pkmn && (pkmn.substituteHp ?? 0) > 0 && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-violet)]/60 bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet-text)]">
                <span>🪆 Sostituto: {pkmn.substituteHp} PS</span>
                <button
                  type="button"
                  onClick={() => {
                    mutateCombatantPokemon(pkmnTargetId, (p) => ({
                      ...p,
                      substituteHp: undefined,
                    }));
                    logCombatEvent(
                      'info',
                      `🪆 Sostituto di ${pkmn.nickname} rimosso manualmente.`,
                    );
                  }}
                  aria-label="Rompi Sostituto"
                  title="Rompi / azzera Sostituto (override Master)"
                  className="pr-btn-compact rounded text-[var(--pr-accent-violet-text)] hover:text-[var(--pr-text)]"
                >
                  ×
                </button>
              </span>
            )}
            {pkmn && (pkmn.perishSongRounds ?? 0) > 0 && (
              <span
                title="Ultimocanto: cadrà KO a 0 Round (si azzera sostituendo il Pokémon)"
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                  pkmn.perishSongRounds === 1
                    ? 'border-[var(--pr-accent-crimson)]/80 bg-[var(--pr-accent-crimson)]/30 text-[var(--pr-accent-crimson-text)]'
                    : 'border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                }`}
              >
                <span>🎵 Ultimocanto: {pkmn.perishSongRounds}</span>
                <button
                  type="button"
                  onClick={() => {
                    mutateCombatantPokemon(pkmnTargetId, (p) => ({
                      ...p,
                      perishSongRounds: undefined,
                    }));
                    logCombatEvent(
                      'info',
                      `🎵 Contatore Ultimocanto di ${pkmn.nickname} azzerato manualmente.`,
                    );
                  }}
                  aria-label="Azzera Ultimocanto"
                  title="Azzera Ultimocanto (override Master)"
                  className="pr-btn-compact rounded hover:text-[var(--pr-text)]"
                >
                  ×
                </button>
              </span>
            )}
            {pkmn?.transformedState && (
              <span className="inline-flex items-center gap-1.5 rounded border border-[var(--pr-accent-violet)]/60 bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet-text)]">
                <span>
                  🎭 Trasformato in {pkmn.transformedState.copiedName}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    mutateCombatantPokemon(pkmnTargetId, (p) =>
                      revertTransformOnPokemon(p),
                    );
                    logCombatEvent(
                      'info',
                      `↩️ ${pkmn.nickname} torna alla sua forma originale.`,
                    );
                  }}
                  aria-label="Ripristina forma originale"
                  title="Ripristina specie, attributi, abilità e mosse originali"
                  className="pr-btn-compact rounded border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/20"
                >
                  ↩️ Ripristina
                </button>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor={`select-${side}`} className="sr-only">
              Seleziona Pokémon {isAttacker ? 'in azione' : 'bersaglio'}
            </label>
            <select
              id={`select-${side}`}
              value={combatantRefId ?? ''}
              onChange={(e) => {
                const nextId = e.target.value || null;
                handleSwitchCombatant(side, nextId);
              }}
              className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs font-medium text-[var(--pr-text)]"
            >
              {isLive
                ? groupedRoomCombatants.map((group) => (
                    <optgroup key={group.key} label={group.label}>
                      {group.items.map((c) => (
                        <option key={c.refId} value={c.refId}>
                          {formatCombatantDisplayName(
                            c.pokemon,
                            group.key.startsWith('npc:'),
                          )}{' '}
                          ({RANK_CONFIGS[c.pokemon.rank].nameIt})
                        </option>
                      ))}
                    </optgroup>
                  ))
                : groupedLocalCombatants.map((group) => (
                    <optgroup key={group.key} label={group.label}>
                      {group.items.map((p) => (
                        <option key={p.instanceId} value={p.instanceId}>
                          {formatCombatantDisplayName(
                            p,
                            group.key.startsWith('npc:'),
                          )}{' '}
                          ({RANK_CONFIGS[p.rank].nameIt})
                        </option>
                      ))}
                    </optgroup>
                  ))}
            </select>
          </div>
        </div>

        {pkmn && sp && derived ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-3">
                <PokemonSprite
                  species={displaySpecies ?? sp}
                  typeChart={data.typeChart}
                  size="lg"
                />
                <div className="min-w-0">
                  <h2 className="font-display truncate text-lg font-bold text-[var(--pr-text)]">
                    {displayName}
                    {pkmn.transformedState && (
                      <span className="ml-1.5 text-xs font-medium text-[var(--pr-accent-violet)]">
                        ({pkmn.transformedState.copiedName}
                        {origSpeciesName ? ` · orig. ${origSpeciesName}` : ''})
                      </span>
                    )}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {displayTypes.map((t) => (
                      <TypeBadge
                        key={t}
                        type={t}
                        typeChart={data.typeChart}
                        size="sm"
                      />
                    ))}
                    <RankBadge rank={pkmn.rank} />
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-end gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const res = rollInitiative(derived.baseInitiative);
                    patchLiveBattle(
                      isAttacker
                        ? { attackerInit: res }
                        : { defenderInit: res },
                    );
                    logCombatEvent(
                      'info',
                      `Iniziativa ${pkmn.nickname}: ${res.base} + d6(${res.die}) = ${res.total}`,
                    );
                  }}
                  className="pr-target-min inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1 text-xs font-medium text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                >
                  <D6SuccessIcon size={14} className="text-[var(--pr-accent-gold)]" />
                  <span>
                    Iniziativa:{' '}
                    {initRoll ? `${initRoll.total}` : `Base ${derived.baseInitiative}`}
                  </span>
                </button>
                <span className="font-mono-num text-[11px] text-[var(--pr-text-muted)]">
                  Dif {derived.effectiveDefense} • D.Sp {derived.effectiveSpDefense}{' '}
                  • Schiv {derived.evasionPool}d6
                </span>
              </div>
            </div>

            {/* HP Controls */}
            <div className="pr-panel-inset space-y-2 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--pr-text-muted)]">
                  <HpHeartIcon size={14} className="text-[var(--pr-accent-crimson-text)]" />
                  <span>
                    PS: <strong className="font-mono-num text-[var(--pr-text)]">{pkmn.currentHp}/{effectiveMaxHp}</strong>
                    {dynamaxExtraHp > 0 && (
                      <span
                        title="PS Extra Dynamax/Gigamax (assorbiti prima dei PS normali)"
                        className="ml-1 rounded bg-[var(--pr-accent-crimson)]/20 px-1 py-0.5 font-mono-num text-[10px] font-bold text-[var(--pr-accent-crimson-text)]"
                      >
                        +{dynamaxExtraHp} Max
                      </span>
                    )}
                  </span>
                </span>
                <div className="flex items-center gap-1.5">
                  <label htmlFor={`card-hp-input-${side}`} className="sr-only">
                    PS attuali di {displayName}
                  </label>
                  <input
                    id={`card-hp-input-${side}`}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={effectiveMaxHp}
                    value={hpInputDraft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setHpInputDraft(val);
                      const parsed = Number.parseInt(val, 10);
                      if (Number.isFinite(parsed)) {
                        const clamped = Math.max(
                          0,
                          Math.min(effectiveMaxHp, parsed),
                        );
                        mutateCombatantPokemon(pkmnTargetId, (p) => ({
                          ...p,
                          currentHp: clamped,
                        }));
                      }
                    }}
                    onBlur={(e) => {
                      const parsed = Number.parseInt(e.target.value.trim(), 10);
                      if (!Number.isFinite(parsed)) {
                        setHpInputDraft(String(pkmn.currentHp));
                        return;
                      }
                      const clamped = Math.max(
                        0,
                        Math.min(effectiveMaxHp, parsed),
                      );
                      setHpInputDraft(String(clamped));
                      if (clamped !== pkmn.currentHp) {
                        mutateCombatantPokemon(pkmnTargetId, (p) => ({
                          ...p,
                          currentHp: clamped,
                        }));
                      }
                    }}
                    className="font-mono-num w-14 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-center text-xs font-bold text-[var(--pr-text)]"
                  />
                  <span className="font-mono-num text-[11px] font-semibold text-[var(--pr-text-muted)]">
                    / {effectiveMaxHp}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-6 gap-1">
                {QUICK_EDIT_HP_STEPS.map((step) => (
                  <button
                    key={`card-hp-${side}-${step}`}
                    type="button"
                    onClick={() =>
                      mutateCombatantPokemon(pkmnTargetId, (p) => ({
                        ...p,
                        currentHp: Math.max(
                          0,
                          Math.min(effectiveMaxHp, p.currentHp + step),
                        ),
                      }))
                    }
                    aria-label={`${step > 0 ? `Aggiungi ${step}` : `Sottrai ${Math.abs(step)}`} PS`}
                    className={`pr-btn-compact font-mono-num rounded border px-1.5 py-1 text-xs font-bold transition-colors ${
                      step < 0
                        ? 'border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-accent-crimson)]/10 text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/20'
                        : 'border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/20'
                    }`}
                  >
                    {step > 0 ? `+${step}` : `−${Math.abs(step)}`}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      mutateCombatantPokemon(pkmnTargetId, {
                        currentHp: derived.maxHp,
                        currentWill: derived.maxWill,
                        statuses: [],
                        flinched: false,
                      });
                      logCombatEvent(
                        'info',
                        `💚 ${displayName}: Cura completa (${derived.maxHp} PS, ${derived.maxWill} PV, stati rimossi).`,
                      );
                    }}
                    className="pr-btn-compact rounded border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25"
                  >
                    Cura
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      mutateCombatantPokemon(pkmnTargetId, (p) => ({
                        ...p,
                        currentHp: 0,
                        ...(typeof p.dynamaxExtraHp === 'number' &&
                        p.dynamaxExtraHp > 0
                          ? { dynamaxExtraHp: 0 }
                          : {}),
                      }));
                      logCombatEvent(
                        'info',
                        `💀 ${displayName} impostato a K.O. (0 PS) dal Master.`,
                      );
                    }}
                    className="pr-btn-compact rounded border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-accent-crimson)]/15 px-2.5 py-0.5 text-xs font-semibold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/25"
                  >
                    KO
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 font-mono-num text-xs font-semibold text-[var(--pr-accent-sky)]">
                    <WillShieldIcon size={13} className="text-[var(--pr-accent-sky)]" />
                    PV {pkmn.currentWill}/{derived.maxWill}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      mutateCombatantPokemon(pkmnTargetId, (p) => ({
                        ...p,
                        currentWill: Math.max(0, p.currentWill - 1),
                      }))
                    }
                    aria-label="Riduci PV di 1"
                    className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-0.5 font-mono-num text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    −1
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      mutateCombatantPokemon(pkmnTargetId, (p) => ({
                        ...p,
                        currentWill: Math.min(derived.maxWill, p.currentWill + 1),
                      }))
                    }
                    aria-label="Aumenta PV di 1"
                    className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-0.5 font-mono-num text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    +1
                  </button>
                </div>
              </div>

              <div className="pr-hp-track">
                <div
                  className="pr-hp-fill"
                  style={{
                    width: `${hpPct}%`,
                    backgroundColor:
                      hpPct > 50
                        ? 'var(--pr-hp-high)'
                        : hpPct > 20
                          ? 'var(--pr-hp-mid)'
                          : 'var(--pr-hp-low)',
                  }}
                />
              </div>

              {derived.pain.fainted || derived.pain.penalty > 0 ? (
                <div className="flex items-center gap-1 text-xs text-[var(--pr-accent-gold)]">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{derived.pain.labelIt}</span>
                </div>
              ) : null}
            </div>

            {/* Action Counter (Multiple Actions) */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[var(--pr-text-muted)]">
                Azione del Round:
              </span>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => {
                      if (
                        isTrackerAutoCounting &&
                        activeTurnTracker.entries.some(
                          (e) => e.refId === pkmnTargetId,
                        )
                      ) {
                        const delta = num - actionNumber;
                        if (delta !== 0) {
                          handleAdjustTrackerActions(pkmnTargetId, delta);
                        }
                        return;
                      }
                      if (isLive) void setRoomActionNumber(side, num);
                      else setArenaActionNumber(side, num);
                    }}
                    aria-pressed={actionNumber === num}
                    className={`pr-btn-compact font-mono-num rounded-md border px-2 py-1 text-xs font-semibold ${
                      actionNumber === num
                        ? 'border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)]'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]'
                    }`}
                    title={`${num}ª Azione: richiede ${num} ${num === 1 ? 'successo' : 'successi'}`}
                  >
                    {num}ª
                  </button>
                ))}
              </div>
            </div>

            {/* Buff / Debuff Strip */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[var(--pr-text-muted)]">
                <span>Buff / Debuff Mosse (non cumulabili, pag. 78)</span>
                <button
                  type="button"
                  onClick={() => {
                    if (pkmnTargetId) {
                      quickEditHelpers.resetCombatantStatStages({
                        refId: pkmnTargetId,
                        ctx,
                      });
                    } else if (isLive) {
                      void resetRoomModifiers(side);
                    } else {
                      resetArenaModifiers(side);
                    }
                  }}
                  className="pr-btn-compact px-1 text-[11px] text-[var(--pr-text-muted)] underline hover:text-[var(--pr-text)]"
                >
                  Azzera
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-6">
                {MODIFIER_KEYS.map(({ key, label }) => {
                  const val = modifiers[key] ?? 0;
                  const ch = modifierChannels?.[key];
                  const hasDualChannel =
                    Boolean(ch && ch.buff > 0 && ch.debuff > 0);
                  return (
                    <div
                      key={key}
                      title={
                        hasDualChannel && ch
                          ? `Aumento ↑${ch.buff} e Riduzione ↓${ch.debuff} attivi (netto ${val > 0 ? `+${val}` : val})`
                          : undefined
                      }
                      className="flex min-w-0 flex-col items-center rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-1.5 py-1"
                    >
                      <span className="text-[10px] text-[var(--pr-text-muted)]">{label}</span>
                      <div className="mt-0.5 flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            if (pkmnTargetId) {
                              quickEditHelpers.updateCombatantStatStage({
                                refId: pkmnTargetId,
                                key,
                                nextValue: val - 1,
                                ctx,
                              });
                            } else if (isLive) {
                              void setRoomModifier(side, key, val - 1);
                            } else {
                              setArenaModifier(side, key, val - 1);
                            }
                          }}
                          aria-label={`Riduci ${label}`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded bg-[var(--pr-surface-alt)] text-xs font-bold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                        >
                          −
                        </button>
                        <span
                          className={`font-mono-num min-w-[1.5rem] text-center text-xs font-bold ${
                            val > 0
                              ? 'text-[var(--pr-accent-emerald)]'
                              : val < 0
                                ? 'text-[var(--pr-accent-crimson-text)]'
                                : 'text-[var(--pr-text-muted)]'
                          }`}
                        >
                          {val > 0 ? `+${val}` : val}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (pkmnTargetId) {
                              quickEditHelpers.updateCombatantStatStage({
                                refId: pkmnTargetId,
                                key,
                                nextValue: val + 1,
                                ctx,
                              });
                            } else if (isLive) {
                              void setRoomModifier(side, key, val + 1);
                            } else {
                              setArenaModifier(side, key, val + 1);
                            }
                          }}
                          aria-label={`Aumenta ${label}`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded bg-[var(--pr-surface-alt)] text-xs font-bold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Active Statuses */}
            <div className="space-y-1.5 border-t border-[var(--pr-border)] pt-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {pkmn.statuses.length === 0 ? (
                  <span className="text-xs text-[var(--pr-text-muted)]">
                    Nessuno stato alterato
                  </span>
                ) : (
                  pkmn.statuses.map((st) => {
                    const canRollRecovery =
                      st.id === 'burn1' ||
                      st.id === 'burn2' ||
                      st.id === 'burn3' ||
                      st.id === 'sleep' ||
                      st.id === 'confusion' ||
                      st.id === 'infatuation';
                    return (
                      <div
                        key={st.id}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-xs text-[var(--pr-accent-gold-text)]"
                      >
                        <StatusIcon status={st.id} size={13} />
                        <span>{STATUS_LABELS_IT[st.id]}</span>
                        {canRollRecovery && (
                          <button
                            type="button"
                            onClick={() => {
                              const rec = rollStatusRecovery(pkmn, st.id);
                              replaceCombatantPokemonByMode(
                                isLive,
                                pkmnTargetId,
                                rec.updatedPokemon,
                              );
                              logCombatEvent('status', rec.messageIt);
                            }}
                            className="pr-btn-compact ml-1 rounded bg-[var(--pr-accent-gold)]/30 px-1.5 py-0.5 text-[10px] font-semibold hover:bg-[var(--pr-accent-gold)]/40"
                            title="Tira per curare/superare lo stato"
                          >
                            Tira
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            mutateCombatantPokemon(pkmnTargetId, (p) => ({
                              ...p,
                              statuses: p.statuses.filter((s) => s.id !== st.id),
                            }))
                          }
                          aria-label={`Rimuovi ${STATUS_LABELS_IT[st.id]}`}
                          className="pr-btn-compact ml-0.5 rounded text-[var(--pr-accent-gold-text)] hover:text-[var(--pr-text)]"
                        >
                          ×
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <label htmlFor={`arena-status-${side}`} className="sr-only">
                  Infliggi stato a {pkmn.nickname}
                </label>
                <select
                  id={`arena-status-${side}`}
                  value={inflictTargetSide[side]}
                  onChange={(e) =>
                    setInflictTargetSide((prev) => ({
                      ...prev,
                      [side]: e.target.value as StatusAilmentId,
                    }))
                  }
                  className="min-h-6 min-w-0 flex-1 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-1 text-xs text-[var(--pr-text)]"
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS_IT[s]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const res = inflictStatus(pkmn, sp, inflictTargetSide[side]);
                    if (res.blockedReason) {
                      logCombatEvent('status', res.blockedReason);
                    } else {
                      const berry = applyHeldBerryCheck(res.updatedPokemon, sp);
                      replaceCombatantPokemonByMode(
                        isLive,
                        pkmnTargetId,
                        berry.pokemon,
                      );
                      logCombatEvent(
                        'status',
                        `${pkmn.nickname} affetto da ${STATUS_LABELS_IT[res.appliedId!]}${
                          res.immediateDamage > 0
                            ? ` (−${res.immediateDamage} PS)`
                            : ''
                        }.${berry.logText ? ` • ${berry.logText}` : ''}`,
                      );
                    }
                  }}
                  className="pr-btn-compact rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1 text-xs font-medium text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                >
                  Infliggi
                </button>
              </div>
              {usableBagItems.length > 0 && (
                <div className="flex max-h-32 flex-wrap items-center gap-1 overflow-y-auto pt-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                    Zaino:
                  </span>
                  <CheckboxField
                    checked={battleBagMasterOverride}
                    onChange={(e) =>
                      setBattleBagMasterOverride(e.target.checked)
                    }
                    inline
                    gap="1.5"
                    accentClassName="accent-[var(--pr-accent-gold)]"
                    className="mr-1 text-[10px] font-semibold text-[var(--pr-accent-gold)]"
                  >
                    <span>Override Master</span>
                  </CheckboxField>
                  {usableBagItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        const res = applyTrainerItemToPokemon({
                          applyItem: applyItemToPokemon,
                          pokemon: pkmn,
                          species: sp,
                          item,
                          defenseMode: activeDefenseMode,
                          inBattle: true,
                          consumeFromBag: true,
                          allowMasterOverride: battleBagMasterOverride,
                        });
                        if (res.ok) {
                          replaceCombatantPokemonByMode(
                            isLive,
                            pkmnTargetId,
                            res.updatedPokemon,
                          );
                          if (isTrackerAutoCounting) {
                            const actRef =
                              activeTurnTracker.activeTurnRefId ??
                              pkmnTargetId;
                            const actSide =
                              actRef === attackerRefId
                                ? 'attacker'
                                : actRef === defenderRefId
                                  ? 'defender'
                                  : null;
                            incrementCombatantActions(actRef, actSide, 1);
                          }
                        }
                        const logText =
                          res.ok &&
                          res.warningIt &&
                          !res.messageIt.includes(res.warningIt)
                            ? `${res.messageIt} • ${res.warningIt}`
                            : res.messageIt;
                        logCombatEvent('info', logText);
                      }}
                      className="pr-btn-compact rounded border border-[var(--pr-accent-emerald)]/35 bg-[var(--pr-chip-emerald-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/20"
                    >
                      {item.nameIt} ({formatItemStockLabel(normTrainer, item.id)})
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <p className="text-sm text-[var(--pr-text-muted)]">
            Seleziona un Pokémon per questo slot.
          </p>
        )}
      </div>
    );
}
