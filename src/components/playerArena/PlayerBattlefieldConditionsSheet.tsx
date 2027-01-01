import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import {
  getLocalizedCoverLabel,
  getLocalizedEnvChallengeEffect,
  getLocalizedEnvChallengeLabel,
  getLocalizedHazardLabel,
  getLocalizedScreenLabel,
  getLocalizedTerrainLabel,
  getLocalizedWeatherLabel,
  useI18n,
} from '../../i18n';
import type {
  BattlefieldState,
  CoverLevel,
  EntryHazardId,
  EnvChallengeId,
  ScreenId,
  TerrainId,
  WeatherId,
} from '../../types';
import { useModalDialog } from '../ui/useModalDialog';

export interface PlayerBattlefieldConditionsProps {
  battlefield: BattlefieldState;
  activeWeather: WeatherId;
  trickRoomActive: boolean;
}

export interface PlayerBattlefieldConditionBarProps
  extends PlayerBattlefieldConditionsProps {
  onOpenSheet: () => void;
  className?: string;
}

export interface PlayerBattlefieldConditionsSheetProps
  extends PlayerBattlefieldConditionsProps {
  open: boolean;
  onClose: () => void;
  allyOwnerLabel?: string;
  foeOwnerLabel?: string;
}

interface BattlefieldConditionSummary {
  hasWeather: boolean;
  weatherId: WeatherId;
  weatherRounds: number;
  hasTerrain: boolean;
  terrainId: TerrainId;
  terrainRounds: number;
  trickRoomActive: boolean;
  attackerTailwindRounds: number;
  defenderTailwindRounds: number;
  attackerScreens: ScreenId[];
  defenderScreens: ScreenId[];
  screensCount: number;
  attackerScreenRounds: Partial<Record<ScreenId, number>>;
  defenderScreenRounds: Partial<Record<ScreenId, number>>;
  attackerHazards: EntryHazardId[];
  defenderHazards: EntryHazardId[];
  hazardsCount: number;
  attackerCover: CoverLevel | null;
  defenderCover: CoverLevel | null;
  envChallenge: EnvChallengeId | null;
  hasGlobalConditions: boolean;
  hasAllyConditions: boolean;
  hasFoeConditions: boolean;
  hasAnyCondition: boolean;
}

function summarizeConditions(
  battlefield: BattlefieldState,
  activeWeather: WeatherId,
  trickRoomActive: boolean,
): BattlefieldConditionSummary {
  const weatherId: WeatherId = activeWeather ?? 'none';
  const hasWeather = weatherId !== 'none';
  const weatherRounds = Math.max(0, battlefield.weatherRoundsLeft ?? 0);

  const terrainId: TerrainId = battlefield.terrain ?? 'none';
  const hasTerrain = terrainId !== 'none';
  const terrainRounds = Math.max(0, battlefield.terrainRoundsLeft ?? 0);

  const attackerTailwindRounds = Math.max(
    0,
    battlefield.attackerTailwindRounds ?? 0,
  );
  const defenderTailwindRounds = Math.max(
    0,
    battlefield.defenderTailwindRounds ?? 0,
  );

  const attackerScreens = battlefield.attackerScreens ?? [];
  const defenderScreens = battlefield.defenderScreens ?? [];
  const screensCount = attackerScreens.length + defenderScreens.length;
  const attackerScreenRounds = battlefield.screenRoundsLeft?.attacker ?? {};
  const defenderScreenRounds = battlefield.screenRoundsLeft?.defender ?? {};

  const attackerHazards = battlefield.attackerHazards ?? [];
  const defenderHazards = battlefield.defenderHazards ?? [];
  const hazardsCount = attackerHazards.length + defenderHazards.length;

  const attackerCover =
    battlefield.attackerCover && battlefield.attackerCover !== 'none'
      ? battlefield.attackerCover
      : null;
  const defenderCover =
    battlefield.defenderCover && battlefield.defenderCover !== 'none'
      ? battlefield.defenderCover
      : null;

  const envChallenge =
    battlefield.envChallenge && battlefield.envChallenge !== 'none'
      ? battlefield.envChallenge
      : null;

  const hasGlobalConditions =
    hasWeather || hasTerrain || trickRoomActive || Boolean(envChallenge);
  const hasAllyConditions =
    attackerTailwindRounds > 0 ||
    attackerScreens.length > 0 ||
    attackerHazards.length > 0 ||
    Boolean(attackerCover);
  const hasFoeConditions =
    defenderTailwindRounds > 0 ||
    defenderScreens.length > 0 ||
    defenderHazards.length > 0 ||
    Boolean(defenderCover);
  const hasAnyCondition =
    hasGlobalConditions || hasAllyConditions || hasFoeConditions;

  return {
    hasWeather,
    weatherId,
    weatherRounds,
    hasTerrain,
    terrainId,
    terrainRounds,
    trickRoomActive,
    attackerTailwindRounds,
    defenderTailwindRounds,
    attackerScreens,
    defenderScreens,
    screensCount,
    attackerScreenRounds,
    defenderScreenRounds,
    attackerHazards,
    defenderHazards,
    hazardsCount,
    attackerCover,
    defenderCover,
    envChallenge,
    hasGlobalConditions,
    hasAllyConditions,
    hasFoeConditions,
    hasAnyCondition,
  };
}

export function PlayerBattlefieldConditionBar({
  battlefield,
  activeWeather,
  trickRoomActive,
  onOpenSheet,
  className = '',
}: PlayerBattlefieldConditionBarProps) {
  const { t, lang } = useI18n();
  const summary = summarizeConditions(
    battlefield,
    activeWeather,
    trickRoomActive,
  );

  if (!summary.hasAnyCondition) {
    return null;
  }

  const weatherLabel = getLocalizedWeatherLabel(summary.weatherId, lang);
  const terrainLabel = getLocalizedTerrainLabel(summary.terrainId, lang);
  const inspectTitle = t('playerArena.field.inspectConditionsTitle');
  const hasBothCovers = Boolean(summary.attackerCover && summary.defenderCover);
  const singleCover = summary.defenderCover ?? summary.attackerCover;

  return (
    <div
      data-testid="player-battlefield-condition-bar"
      className={`flex flex-wrap items-center gap-1.5 border-b border-[var(--pr-border)] bg-[var(--pr-surface-alt)]/70 px-3 py-2 text-[11px] ${className}`.trim()}
    >
      {summary.hasWeather && (
        <button
          type="button"
          aria-haspopup="dialog"
          title={
            summary.weatherRounds > 0
              ? t('playerArena.field.weatherRoundsTitle', {
                  rounds: summary.weatherRounds,
                })
              : inspectTitle
          }
          onClick={onOpenSheet}
          className="pr-btn-compact pr-focus-ring inline-flex min-h-6 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold-text)] transition-colors hover:border-[var(--pr-accent-gold)]"
        >
          <span>
            {t('playerArena.field.weatherChip', { weather: weatherLabel })}
          </span>
          {summary.weatherRounds > 0 && (
            <span
              className="inline-flex items-center gap-0.5"
              aria-hidden="true"
            >
              {Array.from({ length: 4 }, (_, i) => (
                <span
                  key={i}
                  className={`inline-block h-1.5 w-1.5 rounded-full ${
                    i < summary.weatherRounds
                      ? 'bg-[#D99B26]'
                      : 'bg-[var(--pr-border-strong)]/45'
                  }`}
                />
              ))}
            </span>
          )}
          {summary.weatherRounds > 0 && (
            <span className="sr-only">
              {t('playerArena.field.weatherRoundsTitle', {
                rounds: summary.weatherRounds,
              })}
            </span>
          )}
        </button>
      )}

      {summary.hasTerrain && (
        <button
          type="button"
          aria-haspopup="dialog"
          title={inspectTitle}
          onClick={onOpenSheet}
          className="pr-btn-compact pr-focus-ring inline-flex min-h-6 cursor-pointer items-center rounded-full border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-emerald-text)] transition-colors hover:border-[var(--pr-accent-emerald)]"
        >
          {summary.terrainRounds > 0
            ? t('playerArena.field.terrainChipRounds', {
                terrain: terrainLabel,
                rounds: summary.terrainRounds,
              })
            : t('playerArena.field.terrainChip', {
                terrain: terrainLabel,
              })}
        </button>
      )}

      {summary.trickRoomActive && (
        <button
          type="button"
          aria-haspopup="dialog"
          title={inspectTitle}
          onClick={onOpenSheet}
          className="pr-btn-compact pr-focus-ring inline-flex min-h-6 cursor-pointer items-center rounded-full border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-violet-text)] transition-colors hover:border-[var(--pr-accent-violet)]"
        >
          {t('playerArena.field.trickRoomChip')}
        </button>
      )}

      {summary.attackerTailwindRounds > 0 && (
        <button
          type="button"
          aria-haspopup="dialog"
          title={inspectTitle}
          onClick={onOpenSheet}
          className="pr-btn-compact pr-focus-ring inline-flex min-h-6 cursor-pointer items-center rounded-full border border-[var(--pr-accent-teal)]/45 bg-[var(--pr-chip-teal-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-teal-text)] transition-colors hover:border-[var(--pr-accent-teal)]"
        >
          {t('playerArena.field.tailwindAtkChip', {
            rounds: summary.attackerTailwindRounds,
          })}
        </button>
      )}

      {summary.defenderTailwindRounds > 0 && (
        <button
          type="button"
          aria-haspopup="dialog"
          title={inspectTitle}
          onClick={onOpenSheet}
          className="pr-btn-compact pr-focus-ring inline-flex min-h-6 cursor-pointer items-center rounded-full border border-[var(--pr-accent-teal)]/45 bg-[var(--pr-chip-teal-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-teal-text)] transition-colors hover:border-[var(--pr-accent-teal)]"
        >
          {t('playerArena.field.tailwindDefChip', {
            rounds: summary.defenderTailwindRounds,
          })}
        </button>
      )}

      {summary.screensCount > 0 && (
        <button
          type="button"
          aria-haspopup="dialog"
          title={inspectTitle}
          onClick={onOpenSheet}
          className="pr-btn-compact pr-focus-ring inline-flex min-h-6 cursor-pointer items-center rounded-full border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-sky-text)] transition-colors hover:border-[var(--pr-accent-sky)]"
        >
          {t('playerArena.field.screensChip', { count: summary.screensCount })}
        </button>
      )}

      {summary.hazardsCount > 0 && (
        <button
          type="button"
          aria-haspopup="dialog"
          title={inspectTitle}
          onClick={onOpenSheet}
          className="pr-btn-compact pr-focus-ring inline-flex min-h-6 cursor-pointer items-center rounded-full border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold-text)] transition-colors hover:border-[var(--pr-accent-gold)]"
        >
          {t('playerArena.field.hazardsChip', { count: summary.hazardsCount })}
        </button>
      )}

      {hasBothCovers ? (
        <>
          {summary.attackerCover && (
            <button
              type="button"
              aria-haspopup="dialog"
              title={inspectTitle}
              onClick={onOpenSheet}
              className="pr-btn-compact pr-focus-ring inline-flex min-h-6 cursor-pointer items-center rounded-full border border-[var(--pr-accent-teal)]/45 bg-[var(--pr-chip-teal-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-teal-text)] transition-colors hover:border-[var(--pr-accent-teal)]"
            >
              {t('playerArena.field.coverAtkChip', {
                cover: getLocalizedCoverLabel(summary.attackerCover, lang),
              })}
            </button>
          )}
          {summary.defenderCover && (
            <button
              type="button"
              aria-haspopup="dialog"
              title={inspectTitle}
              onClick={onOpenSheet}
              className="pr-btn-compact pr-focus-ring inline-flex min-h-6 cursor-pointer items-center rounded-full border border-[var(--pr-accent-teal)]/45 bg-[var(--pr-chip-teal-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-teal-text)] transition-colors hover:border-[var(--pr-accent-teal)]"
            >
              {t('playerArena.field.coverDefChip', {
                cover: getLocalizedCoverLabel(summary.defenderCover, lang),
              })}
            </button>
          )}
        </>
      ) : (
        singleCover && (
          <button
            type="button"
            aria-haspopup="dialog"
            title={inspectTitle}
            onClick={onOpenSheet}
            className="pr-btn-compact pr-focus-ring inline-flex min-h-6 cursor-pointer items-center rounded-full border border-[var(--pr-accent-teal)]/45 bg-[var(--pr-chip-teal-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-teal-text)] transition-colors hover:border-[var(--pr-accent-teal)]"
          >
            {t('playerArena.field.coverChip', {
              cover: getLocalizedCoverLabel(singleCover, lang),
            })}
          </button>
        )
      )}

      {summary.envChallenge && (
        <button
          type="button"
          aria-haspopup="dialog"
          title={getLocalizedEnvChallengeEffect(summary.envChallenge, lang)}
          onClick={onOpenSheet}
          className="pr-btn-compact pr-focus-ring inline-flex min-h-6 cursor-pointer items-center rounded-full border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-crimson-text)] transition-colors hover:border-[var(--pr-accent-crimson)]"
        >
          {t('playerArena.field.envChallengeChip', {
            challenge: getLocalizedEnvChallengeLabel(
              summary.envChallenge,
              lang,
            ),
          })}
        </button>
      )}
    </div>
  );
}

// oxlint-disable-next-line react/only-export-components -- Exported helper for unit testing close-state sync
export function syncBattlefieldConditionsSheetCloseState(
  open: boolean,
  hasAnyCondition: boolean,
  onClose: () => void,
): boolean {
  if (open && !hasAnyCondition) {
    onClose();
    return true;
  }
  return false;
}

export function PlayerBattlefieldConditionsSheet({
  battlefield,
  activeWeather,
  trickRoomActive,
  open,
  onClose,
  allyOwnerLabel,
  foeOwnerLabel,
}: PlayerBattlefieldConditionsSheetProps) {
  const { t, lang } = useI18n();
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  const summary = summarizeConditions(
    battlefield,
    activeWeather,
    trickRoomActive,
  );
  const effectiveOpen = open && summary.hasAnyCondition;

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    syncBattlefieldConditionsSheetCloseState(
      open,
      summary.hasAnyCondition,
      () => onCloseRef.current(),
    );
  }, [open, summary.hasAnyCondition]);

  const { dialogRef, requestClose, handleCancel, handleClose } = useModalDialog(
    {
      open: effectiveOpen,
      onClose,
    },
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!effectiveOpen || !dialog) return;
    const handleBackdropClick = (event: MouseEvent) => {
      if (event.target === dialog) {
        requestClose();
      }
    };
    dialog.addEventListener('click', handleBackdropClick);
    return () => {
      dialog.removeEventListener('click', handleBackdropClick);
    };
  }, [effectiveOpen, dialogRef, requestClose]);

  if (!effectiveOpen) {
    return null;
  }

  const formatRoundsLeft = (rounds: number): string =>
    rounds === 1
      ? t('playerArena.field.conditionsRoundsLeftOne', { rounds })
      : t('playerArena.field.conditionsRoundsLeftMany', { rounds });

  const allyHeading = allyOwnerLabel
    ? t('playerArena.field.conditionsAllySideNamedHeader', {
        owner: allyOwnerLabel,
      })
    : t('playerArena.field.conditionsAllySideHeader');

  const foeHeading = foeOwnerLabel
    ? t('playerArena.field.conditionsFoeSideNamedHeader', {
        owner: foeOwnerLabel,
      })
    : t('playerArena.field.conditionsFoeSideHeader');

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClose={handleClose}
      className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[80vh] w-full max-w-none overflow-hidden rounded-t-2xl rounded-b-none border-x-0 border-b-0 border-t border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-0 text-[var(--pr-text)] shadow-2xl backdrop:bg-black/45 backdrop:backdrop-blur-[1px] md:inset-0 md:m-auto md:max-h-[80vh] md:w-[440px] md:max-w-[calc(100vw-32px)] md:rounded-2xl md:border"
    >
      <div className="flex max-h-[80vh] flex-col overflow-hidden">
        {/* Mobile sheet drag handle */}
        <div
          className="flex justify-center pb-1 pt-2 md:hidden"
          aria-hidden="true"
        >
          <span className="h-1 w-9 rounded-full bg-[var(--pr-border-strong)]/60" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--pr-border)] bg-[var(--pr-surface-alt)]/75 px-4 py-2.5">
          <h2
            id={titleId}
            className="font-display text-sm font-extrabold tracking-tight text-[var(--pr-text)]"
          >
            {t('playerArena.field.conditionsSheetTitle')}
          </h2>
          <button
            type="button"
            onClick={requestClose}
            aria-label={t('playerArena.field.conditionsSheetCloseAria')}
            className="pr-btn-compact pr-focus-ring inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] transition-colors hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="divide-y divide-[var(--pr-border)] overflow-y-auto px-4 py-2.5 text-xs">
          {summary.hasGlobalConditions && (
            <section className="py-2.5 first:pt-0.5 last:pb-1">
              <h3 className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                {t('playerArena.field.conditionsGlobalHeader')}
              </h3>
              <ul className="space-y-1.5 text-[var(--pr-text)]">
                {summary.hasWeather && (
                  <li className="flex items-start gap-2">
                    <span
                      className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D99B26]"
                      aria-hidden="true"
                    />
                    <span>
                      <strong className="font-semibold">
                        {getLocalizedWeatherLabel(summary.weatherId, lang)}
                      </strong>
                      {summary.weatherRounds > 0 && (
                        <span className="text-[var(--pr-text-muted)]">
                          {' '}
                          ({formatRoundsLeft(summary.weatherRounds)})
                        </span>
                      )}
                    </span>
                  </li>
                )}
                {summary.hasTerrain && (
                  <li className="flex items-start gap-2">
                    <span
                      className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--pr-accent-emerald)]"
                      aria-hidden="true"
                    />
                    <span>
                      <strong className="font-semibold">
                        {getLocalizedTerrainLabel(summary.terrainId, lang)}
                      </strong>
                      {summary.terrainRounds > 0 && (
                        <span className="text-[var(--pr-text-muted)]">
                          {' '}
                          ({formatRoundsLeft(summary.terrainRounds)})
                        </span>
                      )}
                    </span>
                  </li>
                )}
                {summary.trickRoomActive && (
                  <li className="flex items-start gap-2">
                    <span
                      className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--pr-accent-violet)]"
                      aria-hidden="true"
                    />
                    <strong className="font-semibold">
                      {t('playerArena.field.trickRoomChip')}
                    </strong>
                  </li>
                )}
                {summary.envChallenge && (
                  <li className="flex items-start gap-2">
                    <span
                      className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--pr-accent-crimson)]"
                      aria-hidden="true"
                    />
                    <span>
                      <strong className="font-semibold">
                        {getLocalizedEnvChallengeLabel(
                          summary.envChallenge,
                          lang,
                        )}
                      </strong>
                      {getLocalizedEnvChallengeEffect(
                        summary.envChallenge,
                        lang,
                      ) && (
                        <span className="text-[var(--pr-text-muted)]">
                          {' '}
                          —{' '}
                          {getLocalizedEnvChallengeEffect(
                            summary.envChallenge,
                            lang,
                          )}
                        </span>
                      )}
                    </span>
                  </li>
                )}
              </ul>
            </section>
          )}

          {summary.hasAllyConditions && (
            <section className="py-2.5 first:pt-0.5 last:pb-1">
              <h3 className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--pr-accent-sky-text)]">
                {allyHeading}
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {summary.attackerTailwindRounds > 0 && (
                  <span className="rounded-md border border-[var(--pr-accent-teal)]/45 bg-[var(--pr-chip-teal-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-teal-text)]">
                    {t('playerArena.field.conditionsTailwindDetail', {
                      rounds: summary.attackerTailwindRounds,
                    })}
                  </span>
                )}
                {summary.attackerScreens.map((screen) => {
                  const rounds = summary.attackerScreenRounds[screen] ?? 0;
                  return (
                    <span
                      key={`ally-screen-${screen}`}
                      className="rounded-md border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-sky-text)]"
                    >
                      {getLocalizedScreenLabel(screen, lang)}
                      {rounds > 0
                        ? ` (${t('playerArena.hud.roundsShort', { rounds })})`
                        : ''}
                    </span>
                  );
                })}
                {summary.attackerHazards.map((hazard) => (
                  <span
                    key={`ally-hazard-${hazard}`}
                    className="rounded-md border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-gold-text)]"
                  >
                    {getLocalizedHazardLabel(hazard, lang)}
                  </span>
                ))}
                {summary.attackerCover && (
                  <span className="rounded-md border border-[var(--pr-accent-teal)]/45 bg-[var(--pr-chip-teal-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-teal-text)]">
                    {getLocalizedCoverLabel(summary.attackerCover, lang)}
                  </span>
                )}
              </div>
            </section>
          )}

          {summary.hasFoeConditions && (
            <section className="py-2.5 first:pt-0.5 last:pb-1">
              <h3 className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--pr-accent-emerald-text)]">
                {foeHeading}
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {summary.defenderTailwindRounds > 0 && (
                  <span className="rounded-md border border-[var(--pr-accent-teal)]/45 bg-[var(--pr-chip-teal-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-teal-text)]">
                    {t('playerArena.field.conditionsTailwindDetail', {
                      rounds: summary.defenderTailwindRounds,
                    })}
                  </span>
                )}
                {summary.defenderScreens.map((screen) => {
                  const rounds = summary.defenderScreenRounds[screen] ?? 0;
                  return (
                    <span
                      key={`foe-screen-${screen}`}
                      className="rounded-md border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-sky-text)]"
                    >
                      {getLocalizedScreenLabel(screen, lang)}
                      {rounds > 0
                        ? ` (${t('playerArena.hud.roundsShort', { rounds })})`
                        : ''}
                    </span>
                  );
                })}
                {summary.defenderHazards.map((hazard) => (
                  <span
                    key={`foe-hazard-${hazard}`}
                    className="rounded-md border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-gold-text)]"
                  >
                    {getLocalizedHazardLabel(hazard, lang)}
                  </span>
                ))}
                {summary.defenderCover && (
                  <span className="rounded-md border border-[var(--pr-accent-teal)]/45 bg-[var(--pr-chip-teal-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-teal-text)]">
                    {getLocalizedCoverLabel(summary.defenderCover, lang)}
                  </span>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </dialog>
  );
}
