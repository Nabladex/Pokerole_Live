import { ArrowLeftRight, ChevronDown, Trash2, X } from 'lucide-react';
import teamTwoSketchImg from '../../assets/corebook/sketches/team-2.webp';
import { calculateDerivedStats } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import { HpHeartIcon, PokeballIcon } from '../icons';
import { PokemonSprite } from '../PokemonSprite';
import { RankBadge } from '../RankBadge';
import { TypeBadge } from '../TypeBadge';
import type { TeamTabCtx } from './useTeamTabController';

interface PcBoxSubTabProps {
  ctx: TeamTabCtx;
  data: GameData;
}

export function PcBoxSubTab({ ctx, data }: PcBoxSubTabProps) {
  const {
    activeArenaInstanceIds,
    activeDefenseMode,
    box,
    confirmReleaseBoxId,
    effectiveSubTab,
    handleReleaseFromBox,
    handleSwapWithBox,
    handleWithdrawFromBox,
    pcBoxBusy,
    pcBoxNotice,
    setConfirmReleaseBoxId,
    setPcBoxNotice,
    setSwapTargetBoxId,
    swapTargetBoxId,
    team,
  } = ctx;

  return (
    <>
      {/* Box PC (N) - Sezione a scomparsa mobile-first */}
      {effectiveSubTab === 'box' && (
      <details
        open
        aria-label="Box PC Pokémon"
        className="pr-card-editorial pr-sketch-container group"
      >
        <summary className="pr-sheet-header min-h-11 cursor-pointer list-none transition-colors hover:bg-[var(--pr-surface-hover)] [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
            <PokeballIcon size={16} className="shrink-0 text-[var(--pr-accent-sky)]" />
            <span>Box PC ({box.length})</span>
            {team.length >= 6 && (
              <span className="rounded-md border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold)]">
                Squadra piena (6/6)
              </span>
            )}
          </span>
          <ChevronDown
            className="h-4 w-4 text-[var(--pr-text-muted)] transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>

        <div className="relative space-y-3 p-4">
          {pcBoxNotice && (
            <div
              role="status"
              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                pcBoxNotice.ok
                  ? 'border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/12 text-[var(--pr-text)]'
                  : 'border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 text-[var(--pr-accent-crimson-text)]'
              }`}
            >
              <span>{pcBoxNotice.text}</span>
              <button
                type="button"
                onClick={() => setPcBoxNotice(null)}
                aria-label="Chiudi avviso Box PC"
                className="pr-btn-compact rounded p-0.5 opacity-75 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {box.length === 0 ? (
            <div className="pr-sketch-container pr-panel-inset pr-paper-surface border-dashed border-[var(--pr-border-strong)] p-8 text-center">
              <img
                src={teamTwoSketchImg}
                alt=""
                aria-hidden="true"
                className="pr-sketch-watermark pr-sketch-subtle right-2 top-1/2 w-52 -translate-y-1/2 object-contain"
              />
              <p className="text-xs text-[var(--pr-text-muted)]">
                Nessun Pokémon nel Box PC. Puoi depositare un Pokémon dalla sua
                scheda per fare spazio in squadra.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {box.map((pkmn) => {
                const sp = data.speciesMap[pkmn.speciesId];
                const boxStats = sp
                  ? calculateDerivedStats(pkmn, sp, activeDefenseMode)
                  : null;
                const swappableTeam = team.filter(
                  (t) => !activeArenaInstanceIds.has(t.instanceId),
                );
                const isSwapping = swapTargetBoxId === pkmn.instanceId;
                const isConfirmingRelease =
                  confirmReleaseBoxId === pkmn.instanceId;

                return (
                  <div
                    key={pkmn.instanceId}
                    className="pr-panel-inset flex flex-col justify-between gap-2.5 p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <PokemonSprite
                          species={sp}
                          speciesId={pkmn.speciesId}
                          name={sp?.name ?? pkmn.nickname}
                          typeChart={data.typeChart}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="font-display truncate text-sm font-bold text-[var(--pr-text)]">
                            {pkmn.nickname}
                          </div>
                          {sp && sp.name !== pkmn.nickname && (
                            <div className="truncate text-[11px] text-[var(--pr-text-muted)]">
                              {sp.name}
                            </div>
                          )}
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            <RankBadge rank={pkmn.rank} />
                            {sp?.types.map((t) => (
                              <TypeBadge
                                key={t}
                                type={t}
                                typeChart={data.typeChart}
                                size="sm"
                              />
                            ))}
                            {pkmn.canGigamax && (
                              <span className="inline-flex items-center rounded border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/15 px-1 py-0.5 text-[10px] font-extrabold tracking-wider text-[var(--pr-accent-crimson-text)]">
                                G-MAX
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono-num inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--pr-text-muted)]">
                        <HpHeartIcon size={11} className="shrink-0 text-[var(--pr-accent-crimson-text)]" />
                        {pkmn.currentHp}
                        {boxStats ? `/${boxStats.maxHp}` : ''}
                      </span>
                    </div>

                    {isSwapping ? (
                      <div className="space-y-1.5 rounded-lg border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-surface)] p-2">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--pr-accent-sky)]">
                          <span>Scambia con:</span>
                          <button
                            type="button"
                            onClick={() => setSwapTargetBoxId(null)}
                            className="pr-btn-compact text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
                          >
                            Annulla
                          </button>
                        </div>
                        {swappableTeam.length === 0 ? (
                          <p className="text-[11px] text-[var(--pr-accent-gold)]">
                            Tutti i Pokémon in squadra sono in campo in Arena.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {swappableTeam.map((tPkmn) => (
                              <button
                                key={tPkmn.instanceId}
                                type="button"
                                disabled={pcBoxBusy}
                                onClick={() =>
                                  void handleSwapWithBox(
                                    tPkmn.instanceId,
                                    pkmn.instanceId,
                                    tPkmn.nickname,
                                    pkmn.nickname,
                                  )
                                }
                                className="min-h-8 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-1 text-xs font-semibold text-[var(--pr-text)] hover:border-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/15 disabled:opacity-50"
                              >
                                {tPkmn.nickname}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : isConfirmingRelease ? (
                      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 px-2.5 py-1.5">
                        <span className="text-[11px] font-semibold text-[var(--pr-accent-crimson-text)]">
                          Rilasciare {pkmn.nickname}?
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={pcBoxBusy}
                            onClick={() =>
                              void handleReleaseFromBox(
                                pkmn.instanceId,
                                pkmn.nickname,
                              )
                            }
                            className="pr-btn-primary min-h-8 px-2.5 py-1 text-xs"
                          >
                            Conferma
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmReleaseBoxId(null)}
                            className="pr-btn-secondary min-h-8 px-2 py-1 text-xs"
                          >
                            Annulla
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {team.length < 6 ? (
                          <button
                            type="button"
                            disabled={pcBoxBusy}
                            onClick={() =>
                              void handleWithdrawFromBox(
                                pkmn.instanceId,
                                pkmn.nickname,
                              )
                            }
                            className="min-h-10 flex-1 rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/15 px-2.5 text-xs font-semibold text-[var(--pr-accent-emerald)] transition-colors hover:bg-[var(--pr-accent-emerald)]/25 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Ritira in Squadra
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={pcBoxBusy}
                            onClick={() => {
                              setConfirmReleaseBoxId(null);
                              setSwapTargetBoxId(pkmn.instanceId);
                            }}
                            className="inline-flex min-h-10 flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/15 px-2.5 text-xs font-semibold text-[var(--pr-accent-sky)] transition-colors hover:bg-[var(--pr-accent-sky)]/25 disabled:opacity-40"
                          >
                            <ArrowLeftRight
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Scambia con...</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={pcBoxBusy}
                          onClick={() => {
                            setSwapTargetBoxId(null);
                            setConfirmReleaseBoxId(pkmn.instanceId);
                          }}
                          aria-label={`Rilascia ${pkmn.nickname} dal Box`}
                          className="pr-btn-secondary min-h-10 px-2.5 py-1.5 text-xs hover:border-[var(--pr-accent-crimson)]/60 hover:text-[var(--pr-accent-crimson-text)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Rilascia</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </details>
      )}

    </>
  );
}
