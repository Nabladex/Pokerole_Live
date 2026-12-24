import { RANK_CONFIGS, RANK_ORDER } from '../../engine';
import type { RankId } from '../../types';
import { PokemonSprite } from '../PokemonSprite';
import { RankBadge } from '../RankBadge';
import { SpeciesPicker } from '../SpeciesPicker';
import { TypeBadge } from '../TypeBadge';
import { PokeballIcon } from '../icons';
import { Gift } from 'lucide-react';
import type { MasterTabCtx } from './useMasterTabController';

export type PlayersGiftPanelProps = Pick<
  MasterTabCtx,
  | 'data'
  | 'giftBusy'
  | 'giftNickname'
  | 'giftRank'
  | 'giftSourceLabel'
  | 'giftSpeciesId'
  | 'giftTargetTeamLength'
  | 'giftWillGoToPc'
  | 'handleGiftPokemon'
  | 'isLive'
  | 'liveGiftCandidates'
  | 'localTrainer'
  | 'playersSubTab'
  | 'resolvedGiftTargetPlayer'
  | 'setGiftNickname'
  | 'setGiftRank'
  | 'setGiftSourceLabel'
  | 'setGiftSpeciesId'
  | 'setGiftTargetPlayerId'
  | 'tabIdPrefix'
  | 'team'
>;

export function PlayersGiftPanel({
  data,
  giftBusy,
  giftNickname,
  giftRank,
  giftSourceLabel,
  giftSpeciesId,
  giftTargetTeamLength,
  giftWillGoToPc,
  handleGiftPokemon,
  isLive,
  liveGiftCandidates,
  localTrainer,
  playersSubTab,
  resolvedGiftTargetPlayer,
  setGiftNickname,
  setGiftRank,
  setGiftSourceLabel,
  setGiftSpeciesId,
  setGiftTargetPlayerId,
  tabIdPrefix,
  team,
}: PlayersGiftPanelProps) {
  return (
    <>
            {playersSubTab === 'gift' && (
              <section
                role="tabpanel"
                id={`${tabIdPrefix}-players-panel-gift`}
                aria-labelledby={`${tabIdPrefix}-players-tab-gift`}
                aria-label="Regala Pokémon a un Giocatore"
                className="pr-card space-y-4 border-[var(--pr-accent-emerald)]/40 p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
                      <PokeballIcon
                        size={17}
                        className="text-[var(--pr-accent-emerald)]"
                      />
                      <span>Regala Pokémon (Starter, Premio o Evento)</span>
                    </h2>
                    <p className="text-xs text-[var(--pr-text-muted)]">
                      Genera un Pokémon pulito dal Pokédex e invialo direttamente
                      al giocatore scelto (registra automaticamente la cattura
                      nel suo Pokédex).
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                      giftWillGoToPc
                        ? 'border-[var(--pr-accent-sky)]/50 bg-sky-500/15 text-[var(--pr-accent-sky)]'
                        : 'border-[var(--pr-accent-emerald)]/50 bg-emerald-500/15 text-[var(--pr-accent-emerald)]'
                    }`}
                  >
                    <PokeballIcon size={13} />
                    <span>
                      {giftWillGoToPc
                        ? `Destinazione: Box PC (Squadra piena ${giftTargetTeamLength}/6)`
                        : `Destinazione: In Squadra (${giftTargetTeamLength}/6)`}
                    </span>
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  <div className="space-y-3 lg:col-span-7">
                    <SpeciesPicker
                      pokedex={data.pokedex}
                      typeChart={data.typeChart}
                      selectedSpeciesId={giftSpeciesId}
                      onSelect={(sp) => setGiftSpeciesId(sp.id)}
                      idPrefix="master-gift-species"
                      label="Specie da Regalare"
                    />
                  </div>

                  <div className="space-y-3 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-4 lg:col-span-5">
                    <div>
                      <label
                        htmlFor="gift-target-player"
                        className="mb-1 block text-xs font-bold text-[var(--pr-text)]"
                      >
                        Destinatario
                      </label>
                      {isLive ? (
                        <select
                          id="gift-target-player"
                          value={resolvedGiftTargetPlayer?.playerId ?? ''}
                          onChange={(e) => setGiftTargetPlayerId(e.target.value)}
                          className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-2 text-xs text-[var(--pr-text)]"
                        >
                          {liveGiftCandidates.map((p) => (
                            <option key={p.playerId} value={p.playerId}>
                              {p.trainerName} ({p.role === 'master' ? 'Master' : 'Giocatore'} • Squadra {(p.team ?? []).length}/6)
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-2 text-xs font-semibold text-[var(--pr-text)]">
                          Sessione Locale ({localTrainer.name} • Squadra 
                          {team.length}/6)
                        </div>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="gift-rank"
                        className="mb-1 block text-xs font-bold text-[var(--pr-text)]"
                      >
                        Rango Iniziale
                      </label>
                      <select
                        id="gift-rank"
                        value={giftRank}
                        onChange={(e) => setGiftRank(e.target.value as RankId)}
                        className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-2 text-xs text-[var(--pr-text)]"
                      >
                        {RANK_ORDER.map((r) => (
                          <option key={r} value={r}>
                            {(RANK_CONFIGS[r] ?? RANK_CONFIGS.starter).nameIt}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="gift-nickname"
                        className="mb-1 block text-xs font-bold text-[var(--pr-text)]"
                      >
                        Soprannome (opzionale)
                      </label>
                      <input
                        id="gift-nickname"
                        type="text"
                        value={giftNickname}
                        onChange={(e) => setGiftNickname(e.target.value)}
                        placeholder={`Lascia vuoto per "${data.speciesMap[giftSpeciesId]?.name ?? 'nome specie'}"`}
                        className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-2 text-xs text-[var(--pr-text)]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="gift-source-label"
                        className="mb-1 block text-xs font-bold text-[var(--pr-text)]"
                      >
                        Origine / Motivazione (opzionale)
                      </label>
                      <input
                        id="gift-source-label"
                        type="text"
                        value={giftSourceLabel}
                        onChange={(e) => setGiftSourceLabel(e.target.value)}
                        placeholder="Es. Regalo del Prof. Oak"
                        className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-2 text-xs text-[var(--pr-text)]"
                      />
                    </div>

                    {data.speciesMap[giftSpeciesId] && (
                      <div className="flex items-center gap-3 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                        <PokemonSprite
                          species={data.speciesMap[giftSpeciesId]}
                          speciesId={giftSpeciesId}
                          name={data.speciesMap[giftSpeciesId].name}
                          typeChart={data.typeChart}
                          size="sm"
                        />
                        <div className="min-w-0 text-xs">
                          <div className="font-bold text-[var(--pr-text)]">
                            {giftNickname.trim() ||
                              data.speciesMap[giftSpeciesId].name}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1">
                            <RankBadge rank={giftRank} />
                            {data.speciesMap[giftSpeciesId].types.map((t) => (
                              <TypeBadge
                                key={t}
                                type={t}
                                typeChart={data.typeChart}
                              />
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={
                        giftBusy ||
                        !data.speciesMap[giftSpeciesId] ||
                        (isLive && !resolvedGiftTargetPlayer)
                      }
                      onClick={() => void handleGiftPokemon()}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-40"
                    >
                      <Gift className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {giftBusy
                          ? 'Invio in corso...'
                          : '🎁 Genera e Invia Pokémon'}
                      </span>
                    </button>
                  </div>
                </div>
              </section>
            )}
    </>
  );
}
