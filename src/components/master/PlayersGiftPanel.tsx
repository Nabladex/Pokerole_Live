import { memo } from 'react';
import { RANK_ORDER } from '../../engine';
import {
  getLocalizedRankLabel,
  getLocalizedSpeciesName,
  useI18n,
} from '../../i18n';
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
  | 'resolvedGiftTargetPlayer'
  | 'setGiftNickname'
  | 'setGiftRank'
  | 'setGiftSourceLabel'
  | 'setGiftSpeciesId'
  | 'setGiftTargetPlayerId'
  | 'team'
>;

export const PlayersGiftPanel = memo(function PlayersGiftPanel({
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
  resolvedGiftTargetPlayer,
  setGiftNickname,
  setGiftRank,
  setGiftSourceLabel,
  setGiftSpeciesId,
  setGiftTargetPlayerId,
  team,
}: PlayersGiftPanelProps) {
  const { t, lang } = useI18n();
  const selectedSpecies = data.speciesMap[giftSpeciesId];
  const selectedSpeciesName = selectedSpecies
    ? getLocalizedSpeciesName(selectedSpecies, lang)
    : '';

  return (
    <section
      aria-label={t('master.players.gift.sectionAria')}
      className="pr-card space-y-4 border-[var(--pr-accent-emerald)]/40 p-4 sm:p-5"
    >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
                      <PokeballIcon
                        size={17}
                        className="text-[var(--pr-accent-emerald)]"
                      />
                      <span>{t('master.players.gift.title')}</span>
                    </h2>
                    <p className="text-xs text-[var(--pr-text-muted)]">
                      {t('master.players.gift.subtitle')}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                      giftWillGoToPc
                        ? 'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                        : 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                    }`}
                  >
                    <PokeballIcon size={13} />
                    <span>
                      {giftWillGoToPc
                        ? t('master.players.gift.destPcBox', {
                            count: giftTargetTeamLength,
                          })
                        : t('master.players.gift.destTeam', {
                            count: giftTargetTeamLength,
                          })}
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
                      label={t('master.players.gift.speciesPickerLabel')}
                    />
                  </div>

                  <div className="space-y-3 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-4 lg:col-span-5">
                    <div>
                      <label
                        htmlFor="gift-target-player"
                        className="mb-1 block text-xs font-bold text-[var(--pr-text)]"
                      >
                        {t('master.players.gift.recipientLabel')}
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
                              {t('master.players.gift.recipientOption', {
                                trainer: p.trainerName,
                                role:
                                  p.role === 'master'
                                    ? t('master.players.role.master')
                                    : t('master.players.role.player'),
                                count: (p.team ?? []).length,
                              })}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-2 text-xs font-semibold text-[var(--pr-text)]">
                          {t('master.players.gift.localRecipient', {
                            trainer: localTrainer.name,
                            count: team.length,
                          })}
                        </div>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="gift-rank"
                        className="mb-1 block text-xs font-bold text-[var(--pr-text)]"
                      >
                        {t('master.players.gift.initialRankLabel')}
                      </label>
                      <select
                        id="gift-rank"
                        value={giftRank}
                        onChange={(e) => setGiftRank(e.target.value as RankId)}
                        className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-2 text-xs text-[var(--pr-text)]"
                      >
                        {RANK_ORDER.map((r) => (
                          <option key={r} value={r}>
                            {getLocalizedRankLabel(r, lang)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="gift-nickname"
                        className="mb-1 block text-xs font-bold text-[var(--pr-text)]"
                      >
                        {t('master.players.gift.nicknameLabel')}
                      </label>
                      <input
                        id="gift-nickname"
                        type="text"
                        value={giftNickname}
                        onChange={(e) => setGiftNickname(e.target.value)}
                        placeholder={t('master.players.gift.nicknamePlaceholder', {
                          species:
                            selectedSpeciesName ||
                            t('master.players.gift.speciesNameFallback'),
                        })}
                        className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-2 text-xs text-[var(--pr-text)]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="gift-source-label"
                        className="mb-1 block text-xs font-bold text-[var(--pr-text)]"
                      >
                        {t('master.players.gift.sourceLabel')}
                      </label>
                      <input
                        id="gift-source-label"
                        type="text"
                        value={giftSourceLabel}
                        onChange={(e) => setGiftSourceLabel(e.target.value)}
                        placeholder={t('master.players.gift.sourcePlaceholder')}
                        className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-2 text-xs text-[var(--pr-text)]"
                      />
                    </div>

                    {selectedSpecies && (
                      <div className="flex items-center gap-3 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                        <PokemonSprite
                          species={selectedSpecies}
                          speciesId={giftSpeciesId}
                          name={selectedSpeciesName}
                          typeChart={data.typeChart}
                          size="sm"
                        />
                        <div className="min-w-0 text-xs">
                          <div className="font-bold text-[var(--pr-text)]">
                            {giftNickname.trim() || selectedSpeciesName}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1">
                            <RankBadge rank={giftRank} />
                            {selectedSpecies.types.map((typeId) => (
                              <TypeBadge
                                key={typeId}
                                type={typeId}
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
                        !selectedSpecies ||
                        (isLive && !resolvedGiftTargetPlayer)
                      }
                      onClick={() => void handleGiftPokemon()}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--pr-accent-emerald)] px-4 py-2.5 text-sm font-bold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90 disabled:opacity-40"
                    >
                      <Gift className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {giftBusy
                          ? t('master.players.gift.sending')
                          : t('master.players.gift.submitBtn')}
                      </span>
                    </button>
                  </div>
                </div>
    </section>
  );
});
