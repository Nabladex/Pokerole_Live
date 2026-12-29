import { useEffect, useRef, useState } from 'react';
import { CloudSun, RotateCcw, X } from 'lucide-react';
import {
  COVER_CONFIGS,
  ENV_CHALLENGE_CONFIGS,
  applyTerrainActivationToCombatants,
  resolveArenaSwitchInHazards,
} from '../../engine';
import {
  getLocalizedHazardLabel,
  getLocalizedScreenLabel,
  getLocalizedTerrainLabel,
  getLocalizedWeatherLabel,
  useI18n,
} from '../../i18n';
import type {
  CoverLevel,
  EntryHazardId,
  EnvChallengeId,
  ScreenId,
  TerrainId,
  WeatherId,
} from '../../types';
import { useModalDialog } from '../ui/useModalDialog';
import type { QuickEditAnchorRect } from './CombatantQuickEditSheet';
import type { BattlefieldQuickEditSheetCtx } from './masterUiTypes';
import { replaceCombatantPokemonByMode } from './useArenaDerivedState';

export type BattlefieldQuickEditSection =
  | 'weather'
  | 'terrain'
  | 'tailwind'
  | 'screens'
  | 'hazards'
  | 'environment';

export interface BattlefieldQuickEditSheetProps {
  open: boolean;
  initialSection?: BattlefieldQuickEditSection | null;
  anchorRect?: QuickEditAnchorRect | null;
  onClose: () => void;
  ctx: BattlefieldQuickEditSheetCtx;
}

const WEATHER_OPTIONS: readonly WeatherId[] = [
  'none',
  'sunny',
  'rain',
  'sandstorm',
  'hail',
];

const TERRAIN_OPTIONS: readonly TerrainId[] = [
  'none',
  'grassy',
  'electric',
  'psychic',
  'misty',
];

const SCREEN_OPTIONS: readonly ScreenId[] = [
  'reflect',
  'light-screen',
  'aurora-veil',
];

const HAZARD_OPTIONS: readonly EntryHazardId[] = [
  'stealth-rock',
  'spikes',
  'toxic-spikes',
  'sticky-web',
];

function applyTerrainWithActivation(
  ctx: Pick<
    BattlefieldQuickEditSheetCtx,
    | 'data'
    | 'isLive'
    | 'activeBattlefield'
    | 'patchBattlefield'
    | 'attacker'
    | 'defender'
    | 'attackerRefId'
    | 'defenderRefId'
    | 'attackerSpecies'
    | 'defenderSpecies'
    | 'logCombatEvent'
  >,
  nextTerrain: TerrainId,
): void {
  const {
    data,
    isLive,
    activeBattlefield,
    patchBattlefield,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    logCombatEvent,
  } = ctx;

  patchBattlefield?.({
    terrain: nextTerrain,
    terrainRoundsLeft: nextTerrain === 'none' ? 0 : 5,
    grassyTerrainOwnerSide: undefined,
  });

  const terrainAct = applyTerrainActivationToCombatants(
    nextTerrain,
    [
      ...(attacker && attackerRefId
        ? [
            {
              refId: attackerRefId,
              pokemon: attacker,
              species: attackerSpecies,
              activeTransform: activeBattlefield.attackerTransform,
              fieldContext: defender ? { opponents: [defender] } : undefined,
            },
          ]
        : []),
      ...(defender && defenderRefId && defenderRefId !== attackerRefId
        ? [
            {
              refId: defenderRefId,
              pokemon: defender,
              species: defenderSpecies,
              activeTransform: activeBattlefield.defenderTransform,
              fieldContext: attacker ? { opponents: [attacker] } : undefined,
            },
          ]
        : []),
    ],
    { itemsMap: data.itemsMap },
  );

  for (const [refId, updatedMon] of Object.entries(terrainAct.updatedByRefId)) {
    replaceCombatantPokemonByMode(isLive, refId, updatedMon);
  }
  if (terrainAct.summariesIt.length > 0) {
    logCombatEvent('status', terrainAct.summariesIt.join(' • '));
  }
}

function applySideEntryHazards(
  ctx: Pick<
    BattlefieldQuickEditSheetCtx,
    | 'data'
    | 'isLive'
    | 'activeDefenseMode'
    | 'activeBattlefield'
    | 'masterBattleOptions'
    | 'attacker'
    | 'defender'
    | 'attackerRefId'
    | 'defenderRefId'
    | 'attackerSpecies'
    | 'defenderSpecies'
    | 'applyArenaMoveStatChange'
    | 'applyRoomMoveStatChange'
    | 'applyHeldBerryCheck'
    | 'logCombatEvent'
  >,
  side: 'attacker' | 'defender',
): boolean {
  const {
    data,
    isLive,
    activeDefenseMode,
    activeBattlefield,
    masterBattleOptions,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    applyArenaMoveStatChange,
    applyRoomMoveStatChange,
    applyHeldBerryCheck,
    logCombatEvent,
  } = ctx;

  const targetMon = side === 'attacker' ? attacker : defender;
  const targetRefId = side === 'attacker' ? attackerRefId : defenderRefId;
  const targetSpecies = side === 'attacker' ? attackerSpecies : defenderSpecies;
  const opponentMon = side === 'attacker' ? defender : attacker;
  const sideHazards =
    side === 'attacker'
      ? activeBattlefield.attackerHazards
      : activeBattlefield.defenderHazards;
  const activeTransform =
    side === 'attacker'
      ? activeBattlefield.attackerTransform
      : activeBattlefield.defenderTransform;

  if (!targetMon || !targetRefId || !targetSpecies) return false;

  const { triggered, result: res } = resolveArenaSwitchInHazards({
    pokemon: targetMon,
    species: targetSpecies,
    sideHazards,
    typeChart: data.typeChart,
    defenseMode: activeDefenseMode,
    terrain: activeBattlefield.terrain,
    envChallenge: activeBattlefield.envChallenge,
    itemsMap: data.itemsMap,
    activeTransform,
    fieldContext: opponentMon ? { opponents: [opponentMon] } : undefined,
    masterOverride: Boolean(masterBattleOptions?.allowFreeTransformations),
  });

  if (!triggered) return false;

  const berryRes = applyHeldBerryCheck(res.updatedPokemon, targetSpecies);
  replaceCombatantPokemonByMode(isLive, targetRefId, berryRes.pokemon);

  if (res.dexModifierDelta < 0) {
    if (isLive) {
      void applyRoomMoveStatChange?.(side, 'dexterity', -1);
    } else {
      applyArenaMoveStatChange?.(side, 'dexterity', -1);
    }
  }

  const hzEvents = [
    ...res.events,
    ...(berryRes.logText ? [berryRes.logText] : []),
  ];
  if (hzEvents.length > 0) {
    logCombatEvent('status', hzEvents.join(' • '));
  }

  return true;
}

export function BattlefieldQuickEditSheet({
  open,
  initialSection = null,
  anchorRect = null,
  onClose,
  ctx,
}: BattlefieldQuickEditSheetProps) {
  const { lang } = useI18n();
  const {
    activeWeather,
    activeBattlefield,
    patchBattlefield,
    applyWeatherChangeUnified,
    handleToggleTrickRoom,
    trickRoomActive,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
  } = ctx;

  const terrainRoundsLeft =
    ctx.terrainRoundsLeft ?? activeBattlefield.terrainRoundsLeft ?? 0;
  const screenRoundsLeft = ctx.screenRoundsLeft ?? {
    attacker: activeBattlefield.screenRoundsLeft?.attacker ?? {},
    defender: activeBattlefield.screenRoundsLeft?.defender ?? {},
  };
  const weatherRoundsLeft = activeBattlefield.weatherRoundsLeft ?? 0;

  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : false,
  );

  const sectionRefs = useRef<
    Partial<Record<BattlefieldQuickEditSection, HTMLDivElement | null>>
  >({});

  const { dialogRef, requestClose, handleCancel, handleClose } = useModalDialog(
    {
      open,
      onClose,
    },
  );

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const updateViewport = () => {
      setIsDesktop(window.innerWidth >= 768);
    };
    updateViewport();
    window.addEventListener('resize', updateViewport);
    return () => {
      window.removeEventListener('resize', updateViewport);
    };
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    const handleBackdropClick = (event: MouseEvent) => {
      if (event.target === dialog) {
        requestClose();
      }
    };
    dialog.addEventListener('click', handleBackdropClick);
    return () => {
      dialog.removeEventListener('click', handleBackdropClick);
    };
  }, [open, dialogRef, requestClose]);

  useEffect(() => {
    if (!open || !initialSection) return;
    const targetEl = sectionRefs.current[initialSection];
    if (targetEl && typeof targetEl.scrollIntoView === 'function') {
      targetEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [open, initialSection]);

  if (!open) {
    return null;
  }

  const activeWeatherId = activeWeather ?? 'none';
  const hasAnyCondition =
    activeWeatherId !== 'none' ||
    Boolean(trickRoomActive) ||
    (activeBattlefield.terrain && activeBattlefield.terrain !== 'none') ||
    (activeBattlefield.attackerTailwindRounds ?? 0) > 0 ||
    (activeBattlefield.defenderTailwindRounds ?? 0) > 0 ||
    activeBattlefield.attackerScreens.length > 0 ||
    activeBattlefield.defenderScreens.length > 0 ||
    activeBattlefield.attackerHazards.length > 0 ||
    activeBattlefield.defenderHazards.length > 0 ||
    Boolean(
      activeBattlefield.defenderCover &&
        activeBattlefield.defenderCover !== 'none',
    ) ||
    Boolean(
      activeBattlefield.envChallenge &&
        activeBattlefield.envChallenge !== 'none',
    );

  const toggleScreen = (side: 'attacker' | 'defender', sc: ScreenId) => {
    const fieldKey = side === 'attacker' ? 'attackerScreens' : 'defenderScreens';
    const current = activeBattlefield[fieldKey];
    const active = current.includes(sc);
    const next = active ? current.filter((x) => x !== sc) : [...current, sc];

    if (active && sc in screenRoundsLeft[side]) {
      const nextSideRounds = { ...screenRoundsLeft[side] };
      delete nextSideRounds[sc];
      patchBattlefield?.({
        [fieldKey]: next,
        screenRoundsLeft: {
          attacker:
            side === 'attacker'
              ? nextSideRounds
              : { ...screenRoundsLeft.attacker },
          defender:
            side === 'defender'
              ? nextSideRounds
              : { ...screenRoundsLeft.defender },
        },
      });
    } else {
      patchBattlefield?.({ [fieldKey]: next });
    }
  };

  const toggleHazard = (side: 'attacker' | 'defender', hz: EntryHazardId) => {
    const fieldKey = side === 'attacker' ? 'attackerHazards' : 'defenderHazards';
    const current = activeBattlefield[fieldKey];
    const active = current.includes(hz);
    const next = active ? current.filter((x) => x !== hz) : [...current, hz];
    patchBattlefield?.({ [fieldKey]: next });
  };

  const handleResetAllConditions = () => {
    if (activeWeatherId !== 'none') {
      applyWeatherChangeUnified?.('none');
    }
    if (trickRoomActive) {
      handleToggleTrickRoom?.();
    }
    patchBattlefield?.({
      weatherRoundsLeft: 0,
      terrain: 'none',
      terrainRoundsLeft: 0,
      grassyTerrainOwnerSide: undefined,
      attackerTailwindRounds: 0,
      defenderTailwindRounds: 0,
      attackerScreens: [],
      defenderScreens: [],
      screenRoundsLeft: { attacker: {}, defender: {} },
      attackerHazards: [],
      defenderHazards: [],
      defenderCover: 'none',
      envChallenge: 'none',
    });
  };

  let desktopPopoverStyle: React.CSSProperties | undefined;
  if (isDesktop && typeof window !== 'undefined') {
    const popoverWidth = 464;
    const margin = 16;
    const maxPopoverHeight = Math.min(window.innerHeight - margin * 2, 700);
    if (anchorRect) {
      const preferredLeft = anchorRect.left;
      const clampedLeft = Math.max(
        margin,
        Math.min(window.innerWidth - popoverWidth - margin, preferredLeft),
      );
      const spaceBelow = window.innerHeight - anchorRect.bottom - margin;
      const preferredTop =
        spaceBelow >= 280
          ? Math.min(
              anchorRect.bottom + 8,
              window.innerHeight - maxPopoverHeight - margin,
            )
          : Math.max(margin, window.innerHeight - maxPopoverHeight - margin);
      desktopPopoverStyle = {
        top: `${Math.round(Math.max(margin, preferredTop))}px`,
        left: `${Math.round(clampedLeft)}px`,
      };
    } else {
      desktopPopoverStyle = {
        top: `${margin}px`,
        left: `${Math.max(margin, Math.round((window.innerWidth - popoverWidth) / 2))}px`,
      };
    }
  }

  const sectionCardClass = (section: BattlefieldQuickEditSection) =>
    `pr-panel-inset space-y-2.5 p-3 transition-shadow ${
      initialSection === section
        ? 'ring-2 ring-[var(--pr-accent-gold)]/60'
        : ''
    }`;

  const canApplyAttackerHazards = Boolean(
    attacker &&
      attackerRefId &&
      attackerSpecies &&
      (activeBattlefield.attackerHazards.length > 0 ||
        activeBattlefield.envChallenge === 'minefield'),
  );
  const canApplyDefenderHazards = Boolean(
    defender &&
      defenderRefId &&
      defenderSpecies &&
      (activeBattlefield.defenderHazards.length > 0 ||
        activeBattlefield.envChallenge === 'minefield'),
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="battlefield-quick-edit-title"
      style={desktopPopoverStyle}
      onCancel={handleCancel}
      onClose={handleClose}
      className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85vh] w-full max-w-none overflow-hidden rounded-t-2xl rounded-b-none border-x-0 border-b-0 border-t-2 border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-0 text-[var(--pr-text)] shadow-2xl backdrop:bg-black/45 backdrop:backdrop-blur-[1px] md:inset-x-auto md:bottom-auto md:max-h-[calc(100vh-32px)] md:w-[464px] md:max-w-[464px] md:rounded-2xl md:border-2"
    >
      <div className="flex max-h-[85vh] flex-col overflow-hidden md:max-h-[calc(100vh-32px)]">
        {/* Mobile sheet drag handle */}
        <div className="flex justify-center pt-2 md:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[var(--pr-border-strong)]" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--pr-border)] bg-[var(--pr-surface-alt)]/80 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <CloudSun
              className="h-4 w-4 shrink-0 text-[var(--pr-accent-gold-text)]"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <h2
                id="battlefield-quick-edit-title"
                className="font-display truncate text-sm font-bold text-[var(--pr-text)]"
              >
                Condizioni del Campo
              </h2>
              <p className="text-[10px] font-medium text-[var(--pr-text-muted)]">
                Meteo, Campo, Barriere, Trappole &amp; Riparo
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {hasAnyCondition && (
              <button
                type="button"
                onClick={handleResetAllConditions}
                title="Azzera tutte le condizioni del campo"
                className="pr-btn-compact inline-flex items-center gap-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-[10px] font-bold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Azzera</span>
              </button>
            )}
            <button
              type="button"
              onClick={requestClose}
              aria-label="Chiudi condizioni del campo"
              className="pr-btn-compact inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="space-y-3 overflow-y-auto p-4 text-xs">
          {/* 1. Meteo & Distortozona */}
          <div
            ref={(el) => {
              sectionRefs.current.weather = el;
            }}
            data-section="weather"
            className={sectionCardClass('weather')}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                Meteo &amp; Distortozona
              </h3>
              {activeWeatherId !== 'none' && (
                <div className="flex items-center gap-1">
                  <span className="font-mono-num text-[10px] font-bold text-[var(--pr-text-muted)]">
                    {weatherRoundsLeft}R
                  </span>
                  <button
                    type="button"
                    aria-label="Riduci round Meteo"
                    onClick={() =>
                      patchBattlefield?.({
                        weatherRoundsLeft: Math.max(0, weatherRoundsLeft - 1),
                      })
                    }
                    className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    aria-label="Aumenta round Meteo"
                    onClick={() =>
                      patchBattlefield?.({
                        weatherRoundsLeft: weatherRoundsLeft + 1,
                      })
                    }
                    className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    +
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {WEATHER_OPTIONS.map((w) => {
                const active = activeWeatherId === w;
                return (
                  <button
                    key={`sheet-weather-${w}`}
                    type="button"
                    aria-pressed={active}
                    onClick={() => applyWeatherChangeUnified?.(w)}
                    className={`pr-btn-compact rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    {getLocalizedWeatherLabel(w, lang)}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-[var(--pr-border)] pt-2">
              <span className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
                Ordine Iniziativa
              </span>
              <button
                type="button"
                aria-pressed={Boolean(trickRoomActive)}
                onClick={() => handleToggleTrickRoom?.()}
                className={`pr-btn-compact rounded-md border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  trickRoomActive
                    ? 'border-[var(--pr-accent-violet)]/70 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]'
                    : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                }`}
              >
                Distortozona ⇅ {trickRoomActive ? 'Attiva' : 'Off'}
              </button>
            </div>
          </div>

          {/* 2. Campo Attivo (Terrain) */}
          <div
            ref={(el) => {
              sectionRefs.current.terrain = el;
            }}
            data-section="terrain"
            className={sectionCardClass('terrain')}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                Campo Attivo (Terrain)
              </h3>
              {activeBattlefield.terrain !== 'none' && (
                <div className="flex items-center gap-1">
                  <span className="font-mono-num text-[10px] font-bold text-[var(--pr-accent-emerald-text)]">
                    {terrainRoundsLeft}R
                  </span>
                  <button
                    type="button"
                    aria-label="Riduci round Campo"
                    onClick={() =>
                      patchBattlefield?.({
                        terrainRoundsLeft: Math.max(0, terrainRoundsLeft - 1),
                      })
                    }
                    className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    aria-label="Aumenta round Campo"
                    onClick={() =>
                      patchBattlefield?.({
                        terrainRoundsLeft: terrainRoundsLeft + 1,
                      })
                    }
                    className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    +
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {TERRAIN_OPTIONS.map((t) => {
                const active = activeBattlefield.terrain === t;
                return (
                  <button
                    key={`sheet-terrain-${t}`}
                    type="button"
                    aria-pressed={active}
                    onClick={() => applyTerrainWithActivation(ctx, t)}
                    className={`pr-btn-compact rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    {getLocalizedTerrainLabel(t, lang)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Ventoincoda */}
          <div
            ref={(el) => {
              sectionRefs.current.tailwind = el;
            }}
            data-section="tailwind"
            className={sectionCardClass('tailwind')}
          >
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
              Ventoincoda (+2 Destrezza)
            </h3>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  {
                    label: 'Att.',
                    rounds: activeBattlefield.attackerTailwindRounds ?? 0,
                    key: 'attackerTailwindRounds' as const,
                  },
                  {
                    label: 'Dif.',
                    rounds: activeBattlefield.defenderTailwindRounds ?? 0,
                    key: 'defenderTailwindRounds' as const,
                  },
                ]
              ).map((tw) => (
                <div
                  key={`sheet-tw-${tw.key}`}
                  className="flex items-center justify-between gap-1 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1"
                >
                  <button
                    type="button"
                    aria-pressed={tw.rounds > 0}
                    onClick={() =>
                      patchBattlefield?.({
                        [tw.key]: tw.rounds > 0 ? 0 : 4,
                      })
                    }
                    className={`pr-btn-compact text-left text-[11px] font-semibold ${
                      tw.rounds > 0
                        ? 'text-[var(--pr-accent-teal-text)]'
                        : 'text-[var(--pr-text-muted)]'
                    }`}
                  >
                    🍃 {tw.label} {tw.rounds > 0 ? `(${tw.rounds}R)` : 'Off'}
                  </button>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      aria-label={`Riduci Ventoincoda ${tw.label}`}
                      onClick={() =>
                        patchBattlefield?.({
                          [tw.key]: Math.max(0, tw.rounds - 1),
                        })
                      }
                      className="pr-btn-compact rounded bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                    >
                      −
                    </button>
                    <button
                      type="button"
                      aria-label={`Aumenta Ventoincoda ${tw.label}`}
                      onClick={() =>
                        patchBattlefield?.({
                          [tw.key]: tw.rounds + 1,
                        })
                      }
                      className="pr-btn-compact rounded bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 4. Barriere (Screens) */}
          <div
            ref={(el) => {
              sectionRefs.current.screens = el;
            }}
            data-section="screens"
            className={sectionCardClass('screens')}
          >
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
              Barriere (Screens)
            </h3>
            <div className="flex flex-col gap-2">
              <fieldset className="m-0 min-w-0 border-0 p-0">
                <legend className="mb-1 p-0 text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  Sul Difensore
                </legend>
                <div className="flex flex-wrap gap-1.5">
                  {SCREEN_OPTIONS.map((sc) => {
                    const active = activeBattlefield.defenderScreens.includes(sc);
                    const roundsLeft = screenRoundsLeft.defender[sc];
                    return (
                      <button
                        key={`sheet-def-sc-${sc}`}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleScreen('defender', sc)}
                        className={`pr-btn-compact rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                          active
                            ? 'border-[var(--pr-accent-sky)] bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                            : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                        }`}
                      >
                        {getLocalizedScreenLabel(sc, lang)}
                        {active && roundsLeft ? ` (${roundsLeft}R)` : ''}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <fieldset className="m-0 min-w-0 border-0 p-0">
                <legend className="mb-1 p-0 text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  Sull&apos;Attaccante
                </legend>
                <div className="flex flex-wrap gap-1.5">
                  {SCREEN_OPTIONS.map((sc) => {
                    const active = activeBattlefield.attackerScreens.includes(sc);
                    const roundsLeft = screenRoundsLeft.attacker[sc];
                    return (
                      <button
                        key={`sheet-atk-sc-${sc}`}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleScreen('attacker', sc)}
                        className={`pr-btn-compact rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                          active
                            ? 'border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                            : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                        }`}
                      >
                        {getLocalizedScreenLabel(sc, lang)}
                        {active && roundsLeft ? ` (${roundsLeft}R)` : ''}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            </div>
          </div>

          {/* 5. Trappole d'Ingresso (Entry Hazards) — entrambi i lati */}
          <div
            ref={(el) => {
              sectionRefs.current.hazards = el;
            }}
            data-section="hazards"
            className={sectionCardClass('hazards')}
          >
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
              Trappole d&apos;Ingresso (Hazards)
            </h3>

            <div className="flex flex-col gap-2.5">
              {/* Lato Attaccante */}
              <fieldset className="m-0 min-w-0 space-y-1.5 border-0 p-0">
                <legend className="p-0 text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  Lato Attaccante
                </legend>
                <div className="flex flex-wrap gap-1.5">
                  {HAZARD_OPTIONS.map((hz) => {
                    const active = activeBattlefield.attackerHazards.includes(hz);
                    return (
                      <button
                        key={`sheet-atk-hz-${hz}`}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleHazard('attacker', hz)}
                        className={`pr-btn-compact rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                          active
                            ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                            : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                        }`}
                      >
                        {getLocalizedHazardLabel(hz, lang)}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  disabled={!canApplyAttackerHazards}
                  onClick={() => applySideEntryHazards(ctx, 'attacker')}
                  className="w-full rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25 disabled:opacity-40"
                >
                  Applica Trappole all&apos;Ingresso dell&apos;Attaccante
                </button>
              </fieldset>

              {/* Lato Difensore */}
              <div className="border-t border-[var(--pr-border)] pt-2">
                <fieldset className="m-0 min-w-0 space-y-1.5 border-0 p-0">
                  <legend className="p-0 text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                    Lato Difensore
                  </legend>
                  <div className="flex flex-wrap gap-1.5">
                    {HAZARD_OPTIONS.map((hz) => {
                      const active = activeBattlefield.defenderHazards.includes(hz);
                      return (
                        <button
                          key={`sheet-def-hz-${hz}`}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleHazard('defender', hz)}
                          className={`pr-btn-compact rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                            active
                              ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                              : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                          }`}
                        >
                          {getLocalizedHazardLabel(hz, lang)}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    disabled={!canApplyDefenderHazards}
                    onClick={() => applySideEntryHazards(ctx, 'defender')}
                    className="w-full rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25 disabled:opacity-40"
                  >
                    Applica Trappole all&apos;Ingresso del Difensore
                  </button>
                </fieldset>
              </div>
            </div>
          </div>

          {/* 6. Riparo (Cover) & Sfida Ambientale */}
          <div
            ref={(el) => {
              sectionRefs.current.environment = el;
            }}
            data-section="environment"
            className={sectionCardClass('environment')}
          >
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
              Riparo (Cover) &amp; Sfida Ambientale
            </h3>
            <div className="space-y-2">
              <label className="block text-[11px] text-[var(--pr-text-muted)]">
                Riparo Difensore
                <select
                  aria-label="Riparo Difensore"
                  value={activeBattlefield.defenderCover ?? 'none'}
                  onChange={(e) =>
                    patchBattlefield?.({
                      defenderCover: e.target.value as CoverLevel,
                    })
                  }
                  className="mt-0.5 min-h-7 w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                >
                  {(Object.keys(COVER_CONFIGS) as CoverLevel[]).map((cid) => (
                    <option key={`sheet-cover-${cid}`} value={cid}>
                      {COVER_CONFIGS[cid].labelIt}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-[11px] text-[var(--pr-text-muted)]">
                Sfida Ambientale (p. 95)
                <select
                  aria-label="Sfida Ambientale"
                  value={activeBattlefield.envChallenge ?? 'none'}
                  onChange={(e) =>
                    patchBattlefield?.({
                      envChallenge: e.target.value as EnvChallengeId,
                    })
                  }
                  className="mt-0.5 min-h-7 w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                >
                  {(Object.keys(ENV_CHALLENGE_CONFIGS) as EnvChallengeId[]).map(
                    (eid) => (
                      <option key={`sheet-env-${eid}`} value={eid}>
                        {ENV_CHALLENGE_CONFIGS[eid].labelIt}
                      </option>
                    ),
                  )}
                </select>
              </label>

              {activeBattlefield.envChallenge &&
                activeBattlefield.envChallenge !== 'none' && (
                  <p className="text-[10px] font-medium text-[var(--pr-accent-emerald-text)]">
                    {ENV_CHALLENGE_CONFIGS[activeBattlefield.envChallenge].effectIt}
                  </p>
                )}
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
