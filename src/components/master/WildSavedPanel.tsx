import { memo, useMemo } from 'react';
import { SOFT_MAX_ACTIONS_PER_ROUND, STATUS_LABELS_IT, calculateDerivedStats, createDefaultTurnTracker, sortTurnEntries } from '../../engine';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import { PokemonSprite } from '../PokemonSprite';
import { RankBadge } from '../RankBadge';
import { TypeBadge } from '../TypeBadge';
import { HpHeartIcon, PokeballIcon, StatusIcon } from '../icons';
import { hpFillColor } from './helpers';
import { Dices, Play, Swords, Trash2 } from 'lucide-react';
import type { MasterTabCtx } from './useMasterTabController';

export type WildSavedPanelProps = Pick<
  MasterTabCtx,
  | 'activeDefenseMode'
  | 'activeWildRoster'
  | 'data'
  | 'deployMultiFormationToArena'
  | 'deployTwoAlliesToArena'
  | 'handleDeleteWild'
  | 'handleSendWildToArena'
  | 'isActionBusy'
  | 'isLive'
  | 'livingParticipantPokemonCount'
  | 'livingWildRoster'
  | 'runBusyAction'
  | 'setActiveTab'
  | 'setWildSubTab'
>;

export const WildSavedPanel = memo(function WildSavedPanel({
  activeDefenseMode,
  activeWildRoster,
  data,
  deployMultiFormationToArena,
  deployTwoAlliesToArena,
  handleDeleteWild,
  handleSendWildToArena,
  isActionBusy,
  isLive,
  livingParticipantPokemonCount,
  livingWildRoster,
  runBusyAction,
  setActiveTab,
  setWildSubTab,
}: WildSavedPanelProps) {
  const localArenaTurnTracker = useGameStore((s) => s.arena.turnTracker);
  const localArenaRound = useGameStore((s) => s.arena.round);
  const roomTurnTracker = useRoomStore((s) => s.roomDoc?.arena?.turnTracker);
  const roomArenaRound = useRoomStore((s) => s.roomDoc?.arena?.round);
  const activeArenaRound = isLive ? (roomArenaRound ?? 1) : localArenaRound;
  const activeTurnTracker = useMemo(
    () =>
      (isLive ? roomTurnTracker : localArenaTurnTracker) ??
      createDefaultTurnTracker(activeArenaRound),
    [isLive, roomTurnTracker, localArenaTurnTracker, activeArenaRound],
  );
  const sortedTurnEntries = useMemo(
    () => sortTurnEntries(activeTurnTracker.entries),
    [activeTurnTracker.entries],
  );
  return (
    <>
      {/* Saved Wild Encounters */}
      <section
        aria-label="Incontri selvatici salvati"
        className="pr-card space-y-3 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
            <PokeballIcon
              size={16}
              className="text-[var(--pr-accent-emerald)]"
            />
            <span>
              {isLive
                ? `Selvatici nella Stanza (${activeWildRoster.length})`
                : `Incontri Selvatici in Sessione (${activeWildRoster.length})`}
            </span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {!isLive && livingParticipantPokemonCount >= 2 && (
              <button
                type="button"
                disabled={isActionBusy('deploy-two-allies')}
                onClick={() => void deployTwoAlliesToArena()}
                className="pr-btn-secondary px-2.5 py-1 text-xs disabled:opacity-50"
              >
                <PokeballIcon
                  size={13}
                  className="text-[var(--pr-accent-sky)]"
                />
                <span>Schiera 2 Alleati (2v2)</span>
              </button>
            )}
            {livingWildRoster.length >= 2 && (
              <button
                type="button"
                disabled={isActionBusy('saved-horde-deploy')}
                onClick={() => {
                  const batch = livingWildRoster.slice(0, 5);
                  void runBusyAction('saved-horde-deploy', async () => {
                    await deployMultiFormationToArena({
                      foePokemons: batch,
                      battleFormat: batch.length >= 3 ? 'horde' : '2v2',
                    });
                  });
                }}
                className="pr-btn-primary px-2.5 py-1 text-xs disabled:opacity-50"
              >
                <Swords className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  Schiera Selvatici come Orda (
                  {Math.min(livingWildRoster.length, 5)})
                </span>
              </button>
            )}
          </div>
        </div>

        {activeWildRoster.length === 0 ? (
          <div className="pr-panel-inset flex flex-col items-start gap-3 p-4 text-xs text-[var(--pr-text-muted)]">
            <p>
              Nessun Pokémon selvatico salvato. Genera un incontro dal
              generatore manuale o per habitat per salvarlo qui o inviarlo in
              Arena.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setWildSubTab('manual')}
                className="pr-btn-secondary inline-flex min-h-9 items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
              >
                <PokeballIcon
                  size={13}
                  className="text-[var(--pr-accent-emerald)]"
                />
                <span>Generatore Manuale</span>
              </button>
              <button
                type="button"
                onClick={() => setWildSubTab('habitat')}
                className="pr-btn-secondary inline-flex min-h-9 items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
              >
                <Dices
                  className="h-3.5 w-3.5 text-[var(--pr-accent-gold)]"
                  aria-hidden="true"
                />
                <span>Generatore Habitat</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {activeWildRoster.map((wild) => {
              const sp = data.speciesMap[wild.speciesId];
              if (!sp) {
                return (
                  <div
                    key={wild.instanceId}
                    className="pr-panel-inset flex flex-col justify-between gap-3 border border-[var(--pr-accent-crimson)]/40 p-3.5"
                  >
                    <div className="space-y-1">
                      <div className="font-display truncate text-sm font-bold text-[var(--pr-text)]">
                        {wild.nickname}
                      </div>
                      <p className="text-xs font-medium text-[var(--pr-accent-crimson-text)]">
                        Specie mancante nel Pokédex ({wild.speciesId}).
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <RankBadge rank={wild.rank} />
                      <button
                        type="button"
                        onClick={() => handleDeleteWild(wild.instanceId)}
                        aria-label={`Elimina ${wild.nickname}`}
                        className="pr-target-min inline-flex items-center gap-1 rounded-lg border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-chip-crimson-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/25"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Elimina</span>
                      </button>
                    </div>
                  </div>
                );
              }
              const stats = calculateDerivedStats(wild, sp, activeDefenseMode);
              const hpPct =
                stats.maxHp > 0
                  ? Math.max(0, Math.min(100, (wild.currentHp / stats.maxHp) * 100))
                  : 0;
              return (
                <div
                  key={wild.instanceId}
                  className="pr-panel-inset flex flex-col justify-between gap-3 p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <PokemonSprite
                        species={sp}
                        typeChart={data.typeChart}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="font-display truncate text-sm font-bold text-[var(--pr-text)]">
                          {wild.nickname}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {sp.types.map((t) => (
                            <TypeBadge
                              key={t}
                              type={t}
                              typeChart={data.typeChart}
                              size="sm"
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                    <RankBadge rank={wild.rank} />
                  </div>

                  {(wild.statuses ?? []).length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      {(wild.statuses ?? []).map((st) => (
                        <span
                          key={st.id}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold)]"
                        >
                          <StatusIcon status={st.id} size={12} />
                          <span>{STATUS_LABELS_IT[st.id] ?? st.id}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-[var(--pr-text-muted)]">
                      <span className="font-mono-num inline-flex items-center gap-1 font-semibold text-[var(--pr-text)]">
                        <HpHeartIcon
                          size={12}
                          className="text-[var(--pr-accent-crimson-text)]"
                        />
                        <span>
                          PS {wild.currentHp}/{stats.maxHp}
                        </span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isActionBusy(`wild-arena:${wild.instanceId}`)}
                          onClick={() => void handleSendWildToArena(wild)}
                          className="pr-btn-primary px-2.5 py-1 text-xs disabled:opacity-50"
                        >
                          <Swords className="h-3 w-3" aria-hidden="true" />
                          <span>Arena</span>
                        </button>
                        <button
                          type="button"
                          disabled={isActionBusy(`wild-del:${wild.instanceId}`)}
                          onClick={() => void handleDeleteWild(wild.instanceId)}
                          aria-label={`Elimina ${wild.nickname}`}
                          className="pr-btn-secondary p-1 text-[var(--pr-text-muted)] hover:text-[var(--pr-accent-crimson-text)] disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <div className="pr-hp-track">
                      <div
                        className="pr-hp-fill"
                        style={{
                          width: `${hpPct}%`,
                          backgroundColor: hpFillColor(hpPct),
                        }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      {/* Multi-Combatant Initiative Tracker (allineato a activeArena.turnTracker) */}
      <section
        aria-label="Tracker Iniziativa Multi-Combattente"
        className="space-y-3 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
              <Dices className="h-4 w-4 text-[var(--pr-accent-gold)]" aria-hidden="true" />
              <span>Tracker Iniziativa &amp; Ordine Turni</span>
              <span className="font-mono-num rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold)]">
                Round {activeTurnTracker.active ? activeTurnTracker.round : activeArenaRound}
              </span>
              {activeTurnTracker.freeplayPaused && (
                <span className="rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)]">
                  Pausa Roleplay
                </span>
              )}
            </h2>
            <p className="text-xs text-[var(--pr-text-muted)]">
              Stato in lettura sincronizzato con la Barra Turni dell&apos;Arena
              {isLive ? ' (Live)' : ''}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('arena')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-gold)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-gold)] hover:opacity-90"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Gestisci Barra Turni in Arena</span>
          </button>
        </div>

        {!activeTurnTracker.active || sortedTurnEntries.length === 0 ? (
          <div className="pr-panel-inset flex flex-col items-start gap-3 p-4 text-xs text-[var(--pr-text-subtle)]">
            <p>
              Nessun tracker turni attivo. Apri l&apos;Arena e premi &quot;Avvia
              Lotta / Tira Iniziative&quot; per generare l&apos;ordine di turno.
            </p>
            <button
              type="button"
              onClick={() => setActiveTab('arena')}
              className="pr-btn-secondary inline-flex min-h-9 items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
            >
              <Play className="h-3.5 w-3.5 text-[var(--pr-accent-gold)]" aria-hidden="true" />
              <span>Apri Arena</span>
            </button>
          </div>
        ) : (
          <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {sortedTurnEntries.map((entry, idx) => {
              const isCurrent =
                entry.refId === activeTurnTracker.activeTurnRefId;
              return (
                <li
                  key={entry.refId}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                    isCurrent
                      ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                      : entry.turnCompleted
                        ? 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
                        : 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] text-[var(--pr-text)]'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono-num font-bold text-[var(--pr-accent-gold-text)]">
                        #{idx + 1}
                      </span>
                      <span className="truncate font-bold">
                        {entry.displayName}
                      </span>
                      {isCurrent && (
                        <span className="rounded bg-[var(--pr-accent-emerald)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-on-emerald)]">
                          DI TURNO
                        </span>
                      )}
                      {!isCurrent && entry.turnCompleted && (
                        <span className="rounded bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)]">
                          Ha agito
                        </span>
                      )}
                      {!entry.turnCompleted && entry.delayed && (
                        <span className="rounded bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold-text)]">
                          Ritardato
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-[var(--pr-text-muted)]">
                      <span>
                        {entry.side === 'foes' ? 'Nemico / Selvatico' : 'Squadra'}
                      </span>
                      <span className="font-mono-num text-[var(--pr-accent-sky-text)]">
                        Azioni {entry.actionsUsed}/{SOFT_MAX_ACTIONS_PER_ROUND}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-mono-num rounded-md bg-[var(--pr-surface)] px-2 py-1 text-sm font-bold text-[var(--pr-accent-gold)]">
                      {entry.initiativeTotal}
                    </span>
                    <div className="font-mono-num mt-0.5 text-[10px] text-[var(--pr-text-subtle)]">
                      {entry.baseInitiative}+{entry.initiativeDie}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </>
  );
});
