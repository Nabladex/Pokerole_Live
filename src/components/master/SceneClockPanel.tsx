import { memo } from 'react';
import { MAX_MANUAL_NEW_DAY_DAYS } from '../../engine/outOfCombat';
import {
  getLocalizedSceneEnvironmentLabel,
  getLocalizedTimeOfDayLabel,
  useI18n,
} from '../../i18n';
import { useRoomStore } from '../../store/useRoomStore';
import { DEFAULT_MANUAL_NEW_DAY_OPTIONS, type SceneEnvironmentId, type TimeOfDayId } from '../../types';
import { HpHeartIcon } from '../icons';
import { Moon, Sparkles, Sun } from 'lucide-react';
import {
  useMasterParticipantDerivations,
  type MasterTabCtx,
} from './useMasterTabController';

const MANUAL_NEW_DAY_OPTION_ITEMS = [
  ['applyLongRest', 'Riposo lungo di gruppo (PS/PV al massimo)'],
  ['rechargeKeyStone', 'Ricarica Pietrachiave 10/10'],
  ['advanceDaycare', 'Avanzamento Pensione Pokémon (+1d6 PA/g)'],
  ['healLethalDamage', 'Guarigione Danni Letali (−1/giorno)'],
  [
    'consumeRations',
    'Consumo razioni/cibo dallo Zaino (avviso se mancano)',
  ],
  ['advanceEggs', 'Avanzamento Uova Pokémon (−N giorni)'],
  ['triggerHoneyGather', 'Abilità Mielincetta (+₽200/giorno)'],
  ['triggerRegenerator', 'Abilità Rigenergia (cura giornaliera)'],
  ['triggerPickup', 'Abilità Raccolta (tiro opzionale oggetti)'],
] as const;

export type SceneClockPanelProps = Pick<
  MasterTabCtx,
  | 'activeLastNewDayReport'
  | 'activeSceneClock'
  | 'allRoomPlayerIds'
  | 'clearDaycareSelection'
  | 'consumeRestFood'
  | 'data'
  | 'dayAdvanceMode'
  | 'defaultRewardTargets'
  | 'effectiveTickTargetIds'
  | 'handleAdvanceSceneAction'
  | 'handleExecuteGroupRest'
  | 'handlePrimaryNewDayAction'
  | 'handleUpdateSceneClock'
  | 'isActionBusy'
  | 'isLive'
  | 'liveDaycareByPlayer'
  | 'localBox'
  | 'localDaycareIds'
  | 'newDayPanelOpen'
  | 'pokeCenterIncludePcBox'
  | 'pokeCenterRechargeKeyStone'
  | 'roomParticipants'
  | 'sceneReminders'
  | 'selectAllBoxForDaycare'
  | 'setConsumeRestFood'
  | 'setDayAdvanceMode'
  | 'setNewDayPanelOpen'
  | 'setPokeCenterIncludePcBox'
  | 'setPokeCenterRechargeKeyStone'
  | 'setSceneReminders'
  | 'setTickOptions'
  | 'setTickSelectedPlayerIds'
  | 'team'
  | 'tickBusy'
  | 'tickOptions'
  | 'toggleLiveDaycarePokemon'
  | 'toggleLocalDaycarePokemon'
  | 'toggleTickTarget'
> & {
  tickSelectedPlayerIds?: MasterTabCtx['tickSelectedPlayerIds'];
  pokeCenterMasterOverride?: MasterTabCtx['pokeCenterMasterOverride'];
  setPokeCenterMasterOverride?: MasterTabCtx['setPokeCenterMasterOverride'];
};

export const SceneClockPanel = memo(function SceneClockPanel({
  activeLastNewDayReport,
  activeSceneClock,
  allRoomPlayerIds: propAllRoomPlayerIds,
  clearDaycareSelection,
  consumeRestFood,
  data,
  dayAdvanceMode,
  defaultRewardTargets: propDefaultRewardTargets,
  effectiveTickTargetIds: propEffectiveTickTargetIds,
  handleAdvanceSceneAction,
  handleExecuteGroupRest,
  handlePrimaryNewDayAction,
  handleUpdateSceneClock,
  isActionBusy,
  isLive,
  liveDaycareByPlayer,
  localBox,
  localDaycareIds,
  newDayPanelOpen,
  pokeCenterIncludePcBox,
  pokeCenterMasterOverride = false,
  pokeCenterRechargeKeyStone,
  roomParticipants: propRoomParticipants,
  sceneReminders,
  selectAllBoxForDaycare,
  setConsumeRestFood,
  setDayAdvanceMode,
  setNewDayPanelOpen,
  setPokeCenterIncludePcBox,
  setPokeCenterMasterOverride,
  setPokeCenterRechargeKeyStone,
  setSceneReminders,
  setTickOptions,
  setTickSelectedPlayerIds,
  team,
  tickBusy,
  tickOptions,
  tickSelectedPlayerIds = null,
  toggleLiveDaycarePokemon,
  toggleLocalDaycarePokemon,
  toggleTickTarget,
}: SceneClockPanelProps) {
  const { lang } = useI18n();
  const roomPlayers = useRoomStore((s) => s.roomDoc?.players);
  const liveDerived = useMasterParticipantDerivations({
    roomPlayers: isLive ? roomPlayers : undefined,
    isLive,
    team,
    selectedRewardPlayerIds: null,
    tickSelectedPlayerIds,
    reqTargetIds: [],
    awardTargetId: 'all',
  });
  const hasLivePlayers = Boolean(isLive && roomPlayers);
  const roomParticipants = hasLivePlayers
    ? liveDerived.roomParticipants
    : propRoomParticipants;
  const allRoomPlayerIds = hasLivePlayers
    ? liveDerived.allRoomPlayerIds
    : propAllRoomPlayerIds;
  const defaultRewardTargets = hasLivePlayers
    ? liveDerived.defaultRewardTargets
    : propDefaultRewardTargets;
  const effectiveTickTargetIds = hasLivePlayers
    ? liveDerived.effectiveTickTargetIds
    : propEffectiveTickTargetIds;
  const activeTickOptionCount = MANUAL_NEW_DAY_OPTION_ITEMS.reduce(
    (count, [key]) => count + (tickOptions[key] ? 1 : 0),
    0,
  );
  const totalTickOptionCount = MANUAL_NEW_DAY_OPTION_ITEMS.length;
  const isNarrativeDayMode = dayAdvanceMode === 'narrative';
  const primaryNewDayDisabled = isNarrativeDayMode
    ? isActionBusy('scene-clock')
    : tickBusy || isActionBusy('new-day-tick');

  return (
    <>
      {/* Blocco 3 (alpha-1.1.S): Stato Scena, Ambiente Condiviso & Riposo di Gruppo */}
      <section
        aria-label="Stato Scena, Ambiente Condiviso e Riposo di Gruppo"
        className="space-y-3 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
              {activeSceneClock.timeOfDay === 'night' ? (
                <Moon className="h-4 w-4 text-[var(--pr-accent-violet)]" aria-hidden="true" />
              ) : (
                <Sun className="h-4 w-4 text-[var(--pr-accent-gold)]" aria-hidden="true" />
              )}
              <span>Stato Scena, Ambiente &amp; Riposo di Gruppo</span>
            </h2>
            <p className="text-xs text-[var(--pr-text-muted)]">
              Sincronizza Giorno/Notte e Ambiente (alimenta in automatico{' '}
              <strong>Scuro Ball</strong> e <strong>Sub Ball</strong>) e applica
              Accampamento, Centro Pokémon o Nuovo Giorno sui giocatori selezionati.
            </p>
          </div>
          <span className="font-mono-num inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-text)]">
            <span>
              Giorno {activeSceneClock.day} •{' '}
              {getLocalizedTimeOfDayLabel(activeSceneClock.timeOfDay, lang)} •{' '}
              {getLocalizedSceneEnvironmentLabel(activeSceneClock.environment, lang)} •
              Scena #{activeSceneClock.sceneCount}
            </span>
          </span>
        </div>

        {/* Fascia unica bersagli scena (Live): condivisa tra Riposo, Centro Pokémon, Tick e Pensione */}
        {isLive && roomParticipants.length > 0 && (
          <div
            role="group"
            aria-label="Giocatori bersaglio scena"
            className="space-y-1.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-[var(--pr-text)]">
                  Giocatori bersaglio scena ({effectiveTickTargetIds.length}/
                  {roomParticipants.length})
                </span>
                <span className="text-[11px] text-[var(--pr-text-muted)]">
                  Valido per Accampamento, Centro Pokémon, Tick Nuovo Giorno e Pensione
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setTickSelectedPlayerIds(defaultRewardTargets)
                  }
                  className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                >
                  Solo Giocatori
                </button>
                <button
                  type="button"
                  onClick={() => setTickSelectedPlayerIds(allRoomPlayerIds)}
                  className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                >
                  Tutti
                </button>
                <button
                  type="button"
                  onClick={() => setTickSelectedPlayerIds([])}
                  className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                >
                  Nessuno
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {roomParticipants.map((p) => {
                const checked = effectiveTickTargetIds.includes(p.playerId);
                return (
                  <button
                    key={`scene-target-${p.playerId}`}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => toggleTickTarget(p.playerId)}
                    className={`pr-target-min inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                      checked
                        ? 'border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    <span>{checked ? '✓' : '○'}</span>
                    <span>{p.trainerName}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {sceneReminders.length > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-xs text-[var(--pr-accent-gold-text)]"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-[var(--pr-accent-gold-text)]">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Promemoria Abilità di Scena / Giornaliere</span>
              </div>
              <ul className="space-y-0.5 text-[11px] text-[var(--pr-accent-gold-text)]">
                {sceneReminders.map((rem) => (
                  <li key={`${rem.pokemonId}-${rem.abilityId}`}>
                    <strong>{rem.pokemonNickname}</strong>
                    {rem.ownerName ? ` (${rem.ownerName})` : ''} —{' '}
                    <span className="font-semibold text-[var(--pr-accent-gold-text)]">
                      {rem.abilityNameIt}
                    </span>
                    : {rem.noteIt}
                  </li>
                ))}
              </ul>
            </div>
            <button
              type="button"
              onClick={() => setSceneReminders([])}
              className="pr-btn-compact rounded border border-[var(--pr-accent-gold)]/35 px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/20"
            >
              Chiudi
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {/* Orologio di Scena & Ambiente Condiviso */}
          <div className="space-y-3 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[var(--pr-text)]">
                Tempo &amp; Avanzamento Scena
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={activeSceneClock.day <= 1 || isActionBusy('scene-clock')}
                  aria-label="−1g (solo orologio): indietro di 1 giorno, nessun effetto meccanico"
                  onClick={() =>
                    void handleUpdateSceneClock(
                      {
                        ...activeSceneClock,
                        day: Math.max(1, activeSceneClock.day - 1),
                      },
                      undefined,
                      'Correzione giorno −1g (solo orologio narrativo)',
                    )
                  }
                  className="pr-btn-compact font-mono-num rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-bold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
                >
                  −1g (solo orologio)
                </button>
                <span className="font-mono-num px-1.5 font-bold text-[var(--pr-accent-gold-text)]">
                  G{activeSceneClock.day}
                </span>
              </div>
            </div>

            {/* Azione primaria Nuovo Giorno con selettore esplicito Meccanico / Narrativo */}
            <div className="space-y-2 rounded-lg border border-[var(--pr-accent-gold)]/35 bg-[var(--pr-surface)] p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
                  Modalità Nuovo Giorno
                </span>
                <div
                  role="group"
                  aria-label="Modalità avanzamento Nuovo Giorno"
                  className="inline-flex rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={!isNarrativeDayMode}
                    onClick={() => setDayAdvanceMode('mechanical')}
                    className={`pr-btn-compact rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                      !isNarrativeDayMode
                        ? 'bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                        : 'text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    Tick Meccanico
                  </button>
                  <button
                    type="button"
                    aria-pressed={isNarrativeDayMode}
                    onClick={() => setDayAdvanceMode('narrative')}
                    className={`pr-btn-compact rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                      isNarrativeDayMode
                        ? 'bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]'
                        : 'text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    Solo Orologio (Narrativo)
                  </button>
                </div>
              </div>

              <button
                type="button"
                disabled={primaryNewDayDisabled}
                onClick={() => void handlePrimaryNewDayAction()}
                className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition-colors disabled:opacity-50 ${
                  isNarrativeDayMode
                    ? 'border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/18'
                    : 'bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)] hover:opacity-90'
                }`}
              >
                <Sun className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isNarrativeDayMode
                    ? 'Nuovo Giorno (+1g • Solo orologio)'
                    : `Nuovo Giorno (+${tickOptions.days}g)`}
                </span>
              </button>

              <p className="text-[11px] text-[var(--pr-text-muted)]">
                {isNarrativeDayMode
                  ? 'Aggiorna solo l’orologio di scena (+1g, Giorno) senza cure, razioni, uova o Pensione.'
                  : `Avanza l’orologio di +${tickOptions.days}g ed esegue ${activeTickOptionCount}/${totalTickOptionCount} opzioni meccaniche giornaliere.`}
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={isActionBusy('scene-clock')}
                onClick={() => handleAdvanceSceneAction('next-scene')}
                className="rounded-lg border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-chip-sky-bg)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/18 disabled:opacity-40"
              >
                Avanza Scena (+1)
              </button>
              <button
                type="button"
                disabled={isActionBusy('scene-clock')}
                onClick={() => handleAdvanceSceneAction('toggle-time')}
                className="rounded-lg border border-[var(--pr-accent-violet)]/40 bg-[var(--pr-chip-violet-bg)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/18 disabled:opacity-40"
              >
                {activeSceneClock.timeOfDay === 'day'
                  ? 'Passa a Notte (solo orologio)'
                  : 'Alba (solo orologio)'}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <span className="block text-[11px] font-semibold text-[var(--pr-text-muted)]">
                  Fascia Oraria (Scuro Ball)
                </span>
                <div className="grid grid-cols-2 gap-1">
                  {(['day', 'night'] as TimeOfDayId[]).map((tod) => {
                    const active = activeSceneClock.timeOfDay === tod;
                    return (
                      <button
                        key={tod}
                        type="button"
                        disabled={isActionBusy('scene-clock')}
                        aria-pressed={active}
                        onClick={() =>
                          void handleUpdateSceneClock(
                            { ...activeSceneClock, timeOfDay: tod },
                            'scene',
                            `Fascia oraria → ${getLocalizedTimeOfDayLabel(tod, lang)}`,
                          )
                        }
                        className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40 ${
                          active
                            ? 'border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                            : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]'
                        }`}
                      >
                        {tod === 'night' ? (
                          <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{getLocalizedTimeOfDayLabel(tod, lang)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <span className="block text-[11px] font-semibold text-[var(--pr-text-muted)]">
                  Ambiente (Scuro / Sub Ball)
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {(['open', 'cave', 'water'] as SceneEnvironmentId[]).map(
                    (env) => {
                      const active = activeSceneClock.environment === env;
                      return (
                        <button
                          key={env}
                          type="button"
                          disabled={isActionBusy('scene-clock')}
                          aria-pressed={active}
                          onClick={() =>
                            void handleUpdateSceneClock({
                              ...activeSceneClock,
                              environment: env,
                            })
                          }
                          className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40 ${
                            active
                              ? 'border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                              : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]'
                          }`}
                        >
                          {getLocalizedSceneEnvironmentLabel(env, lang)}
                        </button>
                      );
                    },
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Riposo / Centro Pokémon di Gruppo */}
          <div className="pr-panel-inset space-y-3 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-display inline-flex items-center gap-1.5 font-bold text-[var(--pr-text)]">
                <HpHeartIcon
                  size={15}
                  className="text-[var(--pr-accent-emerald)]"
                />
                <span>Riposo / Centro Pokémon di Gruppo</span>
              </span>
              <span className="font-mono-num text-[11px] text-[var(--pr-text-muted)]">
                {isLive
                  ? `Bersagli attivi: ${effectiveTickTargetIds.length}/${roomParticipants.length}`
                  : `Squadra locale (${team.length} Pokémon)`}
              </span>
            </div>

            <div className="space-y-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
              <label className="inline-flex min-h-6 cursor-pointer items-center gap-2 text-xs text-[var(--pr-text-muted)]">
                <input
                  type="checkbox"
                  checked={consumeRestFood}
                  onChange={(e) => setConsumeRestFood(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--pr-accent-emerald)]"
                />
                <span>
                  Consuma razioni <strong className="text-[var(--pr-text)]">Cibo Pokémon</strong> in Accampamento
                  (+1 Felicità, −2 Danni Letali)
                </span>
              </label>
              <button
                type="button"
                disabled={tickBusy || isActionBusy('group-rest')}
                onClick={() => void handleExecuteGroupRest('camp')}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-[var(--pr-radius-btn)] border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-xs font-bold text-[var(--pr-accent-gold-text)] transition-colors hover:bg-[var(--pr-accent-gold)]/18 disabled:opacity-50"
              >
                <span>⛺ Accampamento di Gruppo</span>
              </button>
            </div>

            <div className="space-y-2 rounded-lg border border-[var(--pr-accent-emerald)]/35 bg-[var(--pr-chip-emerald-bg)] p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--pr-accent-emerald-text)]">
                  <label className="inline-flex min-h-6 cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={pokeCenterIncludePcBox}
                      onChange={(e) =>
                        setPokeCenterIncludePcBox(e.target.checked)
                      }
                      className="h-3.5 w-3.5 rounded accent-[var(--pr-accent-emerald)]"
                    />
                    <span>Includi Box PC</span>
                  </label>
                  <label className="inline-flex min-h-6 cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={pokeCenterRechargeKeyStone}
                      onChange={(e) =>
                        setPokeCenterRechargeKeyStone(e.target.checked)
                      }
                      className="h-3.5 w-3.5 rounded accent-[var(--pr-accent-emerald)]"
                    />
                    <span>Ricarica Pietrachiave</span>
                  </label>
                  <label className="inline-flex min-h-6 cursor-pointer items-center gap-1.5 font-semibold text-[var(--pr-accent-gold-text)]">
                    <input
                      type="checkbox"
                      checked={pokeCenterMasterOverride}
                      onChange={(e) =>
                        setPokeCenterMasterOverride?.(e.target.checked)
                      }
                      className="h-4 w-4 rounded accent-[var(--pr-accent-gold)]"
                    />
                    <span>Override Master</span>
                  </label>
                </div>
                <button
                  type="button"
                  disabled={tickBusy || isActionBusy('pokecenter-heal')}
                  onClick={() => void handleExecuteGroupRest('pokecenter')}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[var(--pr-radius-btn)] bg-[var(--pr-accent-emerald)] px-3 py-2 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <HpHeartIcon size={14} />
                  <span>Centro Pokémon (Cura Totale)</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Blocco 3.0-J (A): Opzioni Avanzate Tick Nuovo Giorno (collassato di default) */}
        <div className="space-y-3 rounded-xl border border-[var(--pr-accent-gold)]/35 bg-[var(--pr-surface-inset)] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Sun className="h-4 w-4 text-[var(--pr-accent-gold)]" aria-hidden="true" />
              <span className="font-bold text-[var(--pr-accent-gold-text)]">
                Opzioni Tick Nuovo Giorno (+1 / +N giorni)
              </span>
              <span className="font-mono-num rounded-full border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold-text)]">
                {activeTickOptionCount}/{totalTickOptionCount} opzioni • +
                {tickOptions.days}g
              </span>
            </div>
            <button
              type="button"
              aria-expanded={newDayPanelOpen}
              onClick={() => setNewDayPanelOpen((v) => !v)}
              className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
            >
              {newDayPanelOpen ? 'Nascondi opzioni' : 'Configura opzioni'}
            </button>
          </div>

          {newDayPanelOpen && (
            <div className="space-y-3">
              {/* Giorni + preset rapidi opzioni */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-[var(--pr-text-muted)]">
                    Numero giorni:
                  </span>
                  {[1, 2, 3, 7].map((d) => {
                    const active = tickOptions.days === d;
                    return (
                      <button
                        key={`tick-days-${d}`}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setTickOptions((prev) => ({ ...prev, days: d }))
                        }
                        className={`pr-btn-compact font-mono-num rounded border px-2 py-0.5 text-[11px] font-bold transition-colors ${
                          active
                            ? 'border-[var(--pr-accent-gold)]/70 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                            : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]'
                        }`}
                      >
                        +{d}
                      </button>
                    );
                  })}
                  <input
                    type="number"
                    min={1}
                    max={MAX_MANUAL_NEW_DAY_DAYS}
                    aria-label="Numero giorni tick manuale"
                    value={tickOptions.days}
                    onChange={(e) =>
                      setTickOptions((prev) => ({
                        ...prev,
                        days: Math.max(
                          1,
                          Math.min(
                            MAX_MANUAL_NEW_DAY_DAYS,
                            Math.trunc(Number(e.target.value) || 1),
                          ),
                        ),
                      }))
                    }
                    className="font-mono-num min-h-6 w-16 rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-xs text-[var(--pr-text)]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setTickOptions((prev) => ({
                        ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
                        days: prev.days,
                      }))
                    }
                    className="pr-btn-compact rounded border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/18"
                  >
                    Seleziona tutto
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTickOptions((prev) => ({
                        days: prev.days,
                        applyLongRest: true,
                        rechargeKeyStone: false,
                        advanceDaycare: false,
                        healLethalDamage: false,
                        consumeRations: false,
                        advanceEggs: false,
                        triggerHoneyGather: false,
                        triggerRegenerator: false,
                        triggerPickup: false,
                      }))
                    }
                    className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    Solo riposo
                  </button>
                </div>
              </div>

              {/* Checklist spunte ManualNewDayOptions */}
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {MANUAL_NEW_DAY_OPTION_ITEMS.map(([key, label]) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-[11px] text-[var(--pr-text)] hover:border-[var(--pr-border-strong)]"
                  >
                    <input
                      type="checkbox"
                      checked={tickOptions[key]}
                      onChange={(e) =>
                        setTickOptions((prev) => ({
                          ...prev,
                          [key]: e.target.checked,
                        }))
                      }
                      className="mt-0.5 h-3.5 w-3.5 rounded accent-[var(--pr-accent-gold)]"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>

              {/* P7-C03: Selettore esplicito Pokémon in Pensione */}
              {tickOptions.advanceDaycare && (
                <div className="space-y-2 rounded-lg border border-[var(--pr-accent-sky)]/35 bg-[var(--pr-surface)] p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[var(--pr-accent-sky-text)]">
                      🏫 Pokémon in Pensione (+1d6 PA/giorno)
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={selectAllBoxForDaycare}
                        className="pr-btn-compact rounded border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-chip-sky-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/18"
                      >
                        Seleziona Box PC
                      </button>
                      <button
                        type="button"
                        onClick={clearDaycareSelection}
                        className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                      >
                        Azzera
                      </button>
                    </div>
                  </div>
                  {isLive ? (
                    effectiveTickTargetIds.length === 0 ? (
                      <p className="text-[11px] text-[var(--pr-text-muted)]">
                        Seleziona almeno un giocatore bersaglio nella fascia in alto per scegliere i Pokémon in Pensione.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {effectiveTickTargetIds.map((pid) => {
                          const p = roomParticipants.find(
                            (x) => x.playerId === pid,
                          );
                          if (!p) return null;
                          const candidates = [
                            ...(p.team ?? []).map((pkmn) => ({
                              pkmn,
                              location: 'Squadra' as const,
                            })),
                            ...(p.pcBox ?? []).map((pkmn) => ({
                              pkmn,
                              location: 'Box' as const,
                            })),
                          ];
                          const selectedIds = liveDaycareByPlayer[pid] ?? [];
                          return (
                            <div key={`daycare-p-${pid}`} className="space-y-1">
                              <div className="text-[10px] font-semibold text-[var(--pr-text-muted)]">
                                {p.trainerName} ({selectedIds.length} selezionati)
                              </div>
                              {candidates.length === 0 ? (
                                <p className="text-[10px] text-[var(--pr-text-subtle)]">
                                  Nessun Pokémon in squadra o nel Box PC.
                                </p>
                              ) : (
                                <div className="flex flex-wrap gap-1.5">
                                  {candidates.map(({ pkmn, location }) => {
                                    const checked = selectedIds.includes(
                                      pkmn.instanceId,
                                    );
                                    return (
                                      <button
                                        key={`dc-${pid}-${pkmn.instanceId}`}
                                        type="button"
                                        aria-pressed={checked}
                                        onClick={() =>
                                          toggleLiveDaycarePokemon(
                                            pid,
                                            pkmn.instanceId,
                                          )
                                        }
                                        className={`pr-target-min inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                          checked
                                            ? 'border-[var(--pr-accent-sky)]/70 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                                            : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                                        }`}
                                      >
                                        <span>{checked ? '✓' : '○'}</span>
                                        <span>
                                          {pkmn.nickname} ({location})
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )
                  ) : (() => {
                    const localCandidates = [
                      ...team.map((pkmn) => ({
                        pkmn,
                        location: 'Squadra' as const,
                      })),
                      ...localBox.map((pkmn) => ({
                        pkmn,
                        location: 'Box' as const,
                      })),
                    ];
                    if (localCandidates.length === 0) {
                      return (
                        <p className="text-[11px] text-[var(--pr-text-muted)]">
                          Nessun Pokémon in squadra o nel Box PC.
                        </p>
                      );
                    }
                    return (
                      <div className="flex flex-wrap gap-1.5">
                        {localCandidates.map(({ pkmn, location }) => {
                          const checked = localDaycareIds.includes(
                            pkmn.instanceId,
                          );
                          return (
                            <button
                              key={`dc-local-${pkmn.instanceId}`}
                              type="button"
                              aria-pressed={checked}
                              onClick={() =>
                                toggleLocalDaycarePokemon(pkmn.instanceId)
                              }
                              className={`pr-target-min inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                checked
                                  ? 'border-[var(--pr-accent-sky)]/70 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                                  : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                              }`}
                            >
                              <span>{checked ? '✓' : '○'}</span>
                              <span>
                                {pkmn.nickname} ({location})
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}
                  <p className="text-[10px] text-[var(--pr-text-subtle)]">
                    Solo i Pokémon selezionati riceveranno i PA della Pensione durante il Tick.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Riepilogo Ultimo Tick (lastNewDayReport): sempre visibile anche con opzioni chiuse */}
        {activeLastNewDayReport && (() => {
          const daycareTotalPa = Object.values(
            activeLastNewDayReport.daycarePaByPokemonId ?? {},
          ).reduce((acc, v) => acc + v, 0);
          return (
            <div className="space-y-2 rounded-xl border border-[var(--pr-accent-sky)]/35 bg-[var(--pr-chip-sky-bg)] p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[var(--pr-accent-sky-text)]">
                  📋 Riepilogo Ultimo Tick (+
                  {activeLastNewDayReport.daysAdvanced}g)
                </span>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {(activeLastNewDayReport.readyToHatchEggIds ?? []).length > 0 && (
                    <span className="rounded bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 font-bold text-[var(--pr-accent-gold-text)]">
                      🐣 {(activeLastNewDayReport.readyToHatchEggIds ?? []).length}{' '}
                      Uova pronte alla schiusa!
                    </span>
                  )}
                  {activeLastNewDayReport.honeyGatherPokedollars > 0 && (
                    <span className="font-mono-num rounded bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 font-semibold text-[var(--pr-accent-gold-text)]">
                      🍯 Mielincetta: +₽
                      {activeLastNewDayReport.honeyGatherPokedollars.toLocaleString(
                        'it-IT',
                      )}
                    </span>
                  )}
                  {daycareTotalPa > 0 && (
                    <span className="font-mono-num rounded bg-[var(--pr-chip-sky-bg)] px-2 py-0.5 font-semibold text-[var(--pr-accent-sky-text)]">
                      🏫 Pensione: +{daycareTotalPa} PA
                    </span>
                  )}
                </div>
              </div>

              {(activeLastNewDayReport.summaryLinesIt ?? []).length > 0 && (
                <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-[var(--pr-text)]">
                  {(activeLastNewDayReport.summaryLinesIt ?? []).map((line, idx) => (
                    <li key={`tick-sum-${idx}`}>{line}</li>
                  ))}
                </ul>
              )}

              {(activeLastNewDayReport.pickupFinds ?? []).length > 0 && (
                <div className="rounded-lg border border-[var(--pr-accent-emerald)]/30 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1.5 text-[11px] text-[var(--pr-accent-emerald-text)]">
                  <strong>🎒 Raccolta:</strong>{' '}
                  {(activeLastNewDayReport.pickupFinds ?? [])
                    .map(
                      (f) =>
                        `${f.pokemonName} → +${f.quantity}× ${data.itemsMap[f.itemId]?.nameIt ?? f.itemId}`,
                    )
                    .join(' • ')}
                </div>
              )}

              {(activeLastNewDayReport.warningsIt ?? []).length > 0 && (
                <div className="space-y-0.5 rounded-lg border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1.5 text-[11px] text-[var(--pr-accent-gold-text)]">
                  {(activeLastNewDayReport.warningsIt ?? []).map((w, idx) => (
                    <div key={`tick-warn-${idx}`}>⚠️ {w}</div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}
      </section>
    </>
  );
});
