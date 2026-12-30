import { memo } from 'react';
import {
  calculateDerivedStats,
  evaluateTrainerRankPromotion,
  normalizeTrainer,
} from '../../engine';
import {
  formatLocalizedNumber,
  getLocalizedItemName,
  getLocalizedRankLabel,
  getLocalizedSpeciesName,
  getLocalizedStatusLabel,
  useI18n,
  type AppLanguage,
  type TranslationKey,
  type TranslationParams,
} from '../../i18n';
import { DEFAULT_ROOM_PLAYER_MONEY, makeCombatantRef } from '../../services/roomHelpers';
import type { RankId } from '../../types';
import { PokemonSprite } from '../PokemonSprite';
import { RankBadge } from '../RankBadge';
import { ContestRibbonIcon, GymBadgeIcon, HpHeartIcon, PokeballIcon, RankIcon, StatusIcon, WillShieldIcon } from '../icons';
import { ClipboardList, Egg, Lock, Unlock, Users } from 'lucide-react';
import type { MasterTabCtx } from './useMasterTabController';

const PROMO_THRESHOLDS: Partial<
  Record<RankId, { minBadges: number; minSeen: number; altMinCaught?: number }>
> = {
  rookie: { minBadges: 0, minSeen: 0 },
  standard: { minBadges: 1, minSeen: 0, altMinCaught: 6 },
  advanced: { minBadges: 4, minSeen: 30 },
  expert: { minBadges: 8, minSeen: 50 },
  ace: { minBadges: 0, minSeen: 80 },
  master: { minBadges: 0, minSeen: 150 },
  champion: { minBadges: 0, minSeen: 0 },
};

function formatPromoReason(
  promo: ReturnType<typeof evaluateTrainerRankPromotion>,
  lang: AppLanguage,
  t: (key: TranslationKey, params?: TranslationParams) => string,
): string {
  if (!promo.nextRank) {
    return t('trainer.promo.maxRank');
  }
  const nextRankLabel = getLocalizedRankLabel(promo.nextRank, lang);
  const req = PROMO_THRESHOLDS[promo.nextRank] ?? { minBadges: 0, minSeen: 0 };
  const metParts: string[] = [];
  const missingParts: string[] = [];
  if (req.minBadges > 0) {
    if (promo.badgeCount >= req.minBadges) {
      metParts.push(
        t('trainer.promo.metBadges', {
          current: promo.badgeCount,
          required: req.minBadges,
        }),
      );
    } else if (
      (req.altMinCaught ?? 0) > 0 &&
      promo.caughtCount >= (req.altMinCaught ?? 0)
    ) {
      metParts.push(
        t('trainer.promo.metCaughtAlt', {
          current: promo.caughtCount,
          required: req.altMinCaught ?? 0,
        }),
      );
    } else {
      missingParts.push(
        t('trainer.promo.missingBadges', {
          required: req.minBadges,
          current: promo.badgeCount,
        }),
      );
    }
  }
  if (req.minSeen > 0) {
    const seenCount = promo.seenCount ?? 0;
    if (seenCount >= req.minSeen) {
      metParts.push(
        t('trainer.promo.metSeen', {
          current: seenCount,
          required: req.minSeen,
        }),
      );
    } else {
      missingParts.push(
        t('trainer.promo.missingSeen', {
          required: req.minSeen,
          current: seenCount,
        }),
      );
    }
  }
  if (promo.canPromote) {
    return t('trainer.promo.met', {
      rank: nextRankLabel,
      criteria: metParts.join(' · ') || t('trainer.promo.metDefault'),
    });
  }
  return t('trainer.promo.missing', {
    rank: nextRankLabel,
    criteria: missingParts.join(t('trainer.promo.andJoin')),
  });
}

export type PlayersRosterPanelProps = Pick<
  MasterTabCtx,
  | 'activeDefenseMode'
  | 'data'
  | 'deployTwoAlliesToArena'
  | 'getLiveError'
  | 'grantRoomPlayerReward'
  | 'handleToggleLockPokedex'
  | 'isActionBusy'
  | 'isLive'
  | 'livingParticipantPokemonCount'
  | 'lockManualPokedexAdd'
  | 'masterUpdateRoomPlayerTrainer'
  | 'rewardItemId'
  | 'rewardItemQty'
  | 'roomParticipants'
  | 'runBusyAction'
  | 'setActiveTab'
  | 'setInspectorTarget'
  | 'setRewardItemId'
  | 'setRewardItemQty'
  | 'setRoomAttacker'
  | 'setRoomDefender'
  | 'setRoomDialogOpen'
  | 'showMasterToast'
  | 'updateRoomPokemon'
>;

export function PlayersRosterPanel({
  activeDefenseMode,
  data,
  deployTwoAlliesToArena,
  getLiveError,
  grantRoomPlayerReward,
  handleToggleLockPokedex,
  isActionBusy,
  isLive,
  livingParticipantPokemonCount,
  lockManualPokedexAdd,
  masterUpdateRoomPlayerTrainer,
  rewardItemId,
  rewardItemQty,
  roomParticipants,
  runBusyAction,
  setActiveTab,
  setInspectorTarget,
  setRewardItemId,
  setRewardItemQty,
  setRoomAttacker,
  setRoomDefender,
  setRoomDialogOpen,
  showMasterToast,
  updateRoomPokemon,
}: PlayersRosterPanelProps) {
  const { t, lang } = useI18n();
  const rewardItemName =
    getLocalizedItemName(data.itemsMap[rewardItemId], lang) || rewardItemId;

  return (
    <>
                {/* Toggle Blocco Pokédex Manuale */}
                <div className="pr-card flex flex-wrap items-center justify-between gap-3 border-[var(--pr-accent-gold)]/40 p-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-display flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
                      <PokeballIcon
                        size={16}
                        className="shrink-0 text-[var(--pr-accent-crimson-text)]"
                      />
                      {lockManualPokedexAdd ? (
                        <Lock
                          className="h-4 w-4 text-[var(--pr-accent-gold)]"
                          aria-hidden="true"
                        />
                      ) : (
                        <Unlock
                          className="h-4 w-4 text-[var(--pr-accent-emerald)]"
                          aria-hidden="true"
                        />
                      )}
                      <span>{t('master.players.roster.lockPokedexTitle')}</span>
                    </div>
                    <p className="text-xs text-[var(--pr-text-muted)]">
                      {t('master.players.roster.lockPokedexDesc')}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    disabled={isActionBusy('toggle-pokedex-lock')}
                    aria-checked={lockManualPokedexAdd}
                    onClick={() => void handleToggleLockPokedex()}
                    className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition-colors disabled:opacity-50 ${
                      lockManualPokedexAdd
                        ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                    }`}
                  >
                    {lockManualPokedexAdd ? (
                      <>
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('master.players.roster.lockPokedexLocked')}</span>
                      </>
                    ) : (
                      <>
                        <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {t('master.players.roster.lockPokedexUnlocked')}
                        </span>
                      </>
                    )}
                  </button>
                </div>

                {isLive ? (
                  <>
      {/* Live Room Participants Overview & Controls for Master */}
      {isLive && (
        <section
          aria-label={t('master.players.roster.sectionAria')}
          className="pr-card space-y-3 p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
              <Users
                className="h-4 w-4 text-[var(--pr-accent-sky)]"
                aria-hidden="true"
              />
              <span>
                {t('master.players.roster.liveControlsTitle', {
                  count: roomParticipants.length,
                })}
              </span>
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-1 text-xs">
                <label
                  htmlFor="roster-quick-reward-item"
                  className="shrink-0 text-[11px] font-semibold text-[var(--pr-text-muted)]"
                >
                  {t('master.players.roster.quickItemLabel')}
                </label>
                <select
                  id="roster-quick-reward-item"
                  value={rewardItemId}
                  onChange={(e) => setRewardItemId(e.target.value)}
                  className="min-w-0 max-w-[11rem] rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1.5 text-xs text-[var(--pr-text)]"
                >
                  {data.items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {getLocalizedItemName(it, lang)}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={rewardItemQty}
                  onChange={(e) =>
                    setRewardItemQty(
                      Math.max(
                        1,
                        Math.min(99, Math.trunc(Number(e.target.value) || 1)),
                      ),
                    )
                  }
                  aria-label={t('master.players.roster.quickItemQtyAria')}
                  className="font-mono-num w-14 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1.5 text-xs text-[var(--pr-text)]"
                />
              </div>
              {livingParticipantPokemonCount >= 2 && (
                <button
                  type="button"
                  disabled={isActionBusy('deploy-two-allies')}
                  onClick={() => void deployTwoAlliesToArena()}
                  className="pr-btn-secondary px-3 py-1.5 text-xs disabled:opacity-50"
                >
                  <PokeballIcon
                    size={13}
                    className="text-[var(--pr-accent-sky)]"
                  />
                  <span>{t('master.players.roster.deployTwoAllies')}</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {roomParticipants.map((p) => {
              const pTrainer = normalizeTrainer({
                name: p.trainerName,
                rank: p.trainerRank,
                badges: p.badges ?? 0,
                badgeList: p.badgeList ?? [],
                ribbons: p.ribbons ?? [],
                pokedex: p.pokedex,
                eggs: p.eggs ?? [],
              });
              const pRankEval = evaluateTrainerRankPromotion(
                pTrainer,
                p.team ?? [],
                p.pcBox ?? [],
              );
              const pEggCount = (p.eggs ?? []).length;
              const nextPromoteRank = pRankEval.nextRank;
              const nextPromoteRankLabel = nextPromoteRank
                ? getLocalizedRankLabel(nextPromoteRank, lang)
                : '';
              const promoReasonText = formatPromoReason(pRankEval, lang, t);
              const promoteBusyKey = `promote-trainer:${p.playerId}`;
              return (
              <div
                key={p.playerId}
                className="pr-panel-inset space-y-2.5 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-bold text-[var(--pr-text)]">
                      {p.trainerName}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        p.role === 'master'
                          ? 'bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                          : 'bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]'
                      }`}
                    >
                      {p.role === 'master'
                        ? t('master.players.role.master')
                        : t('master.players.role.player')}
                    </span>
                    <RankBadge rank={p.trainerRank} />
                    <span className="font-mono-num rounded bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold-text)]">
                      ₽
                      {formatLocalizedNumber(
                        p.money ?? DEFAULT_ROOM_PLAYER_MONEY,
                        undefined,
                        lang,
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={isActionBusy(`reward-money:${p.playerId}`)}
                      onClick={() => {
                        void runBusyAction(
                          `reward-money:${p.playerId}`,
                          async () => {
                            const ok = await grantRoomPlayerReward(p.playerId, {
                              moneyDelta: 500,
                            });
                            if (!ok) {
                              showMasterToast(
                                getLiveError(
                                  t('master.players.roster.rewardMoneyError', {
                                    trainer: p.trainerName,
                                  }),
                                ),
                                'error',
                              );
                              return;
                            }
                            showMasterToast(
                              t('master.players.roster.rewardMoneySuccess', {
                                trainer: p.trainerName,
                              }),
                            );
                          },
                        );
                      }}
                      className="pr-btn-compact font-mono-num rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25 disabled:opacity-50"
                    >
                      +₽500
                    </button>
                    <button
                      type="button"
                      disabled={isActionBusy(`reward-item:${p.playerId}`)}
                      title={t('master.players.roster.rewardItemTitle', {
                        qty: rewardItemQty,
                        item: rewardItemName,
                        trainer: p.trainerName,
                      })}
                      onClick={() => {
                        void runBusyAction(
                          `reward-item:${p.playerId}`,
                          async () => {
                            const ok = await grantRoomPlayerReward(p.playerId, {
                              itemId: rewardItemId,
                              itemQty: rewardItemQty,
                            });
                            if (!ok) {
                              showMasterToast(
                                getLiveError(
                                  t('master.players.roster.rewardItemError', {
                                    trainer: p.trainerName,
                                  }),
                                ),
                                'error',
                              );
                              return;
                            }
                            showMasterToast(
                              t('master.players.roster.rewardItemSuccess', {
                                qty: rewardItemQty,
                                item: rewardItemName,
                                trainer: p.trainerName,
                              }),
                            );
                          },
                        );
                      }}
                      className="pr-btn-compact inline-flex max-w-[12rem] items-center rounded border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25 disabled:opacity-50"
                    >
                      <span className="truncate">
                        +{rewardItemQty}× {rewardItemName}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Mini-riepilogo Medaglie / Fiocchi / Uova & Promozione Rango */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span
                    title={promoReasonText}
                    className="font-mono-num inline-flex flex-wrap items-center gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1 text-[var(--pr-text)]"
                  >
                    <span className="inline-flex items-center gap-1">
                      <GymBadgeIcon
                        size={12}
                        className="text-[var(--pr-accent-gold)]"
                      />
                      <span>
                        {t('master.players.roster.badgesCount', {
                          count: pRankEval.badgeCount,
                        })}
                      </span>
                    </span>
                    <span className="text-[var(--pr-text-subtle)]">•</span>
                    <span className="inline-flex items-center gap-1">
                      <ContestRibbonIcon
                        size={12}
                        className="text-[var(--pr-accent-violet)]"
                      />
                      <span>
                        {t('master.players.roster.ribbonsCount', {
                          count: pRankEval.ribbonCount,
                        })}
                      </span>
                    </span>
                    <span className="text-[var(--pr-text-subtle)]">•</span>
                    <span className="inline-flex items-center gap-1">
                      <Egg
                        className="h-3 w-3 text-[var(--pr-accent-emerald)]"
                        aria-hidden="true"
                      />
                      <span>
                        {t('master.players.roster.eggsCount', {
                          count: pEggCount,
                        })}
                      </span>
                    </span>
                  </span>
                  {pRankEval.canPromote && nextPromoteRank && (
                    <button
                      type="button"
                      disabled={isActionBusy(promoteBusyKey)}
                      title={t('master.players.roster.promoteTitle', {
                        reason: promoReasonText,
                        rank: nextPromoteRankLabel,
                      })}
                      onClick={() => {
                        void runBusyAction(promoteBusyKey, async () => {
                          const res = await masterUpdateRoomPlayerTrainer(
                            p.playerId,
                            { trainerRank: nextPromoteRank },
                          );
                          if (!res.ok) {
                            showMasterToast(
                              getLiveError(
                                res.reason ??
                                  t('master.players.roster.promoteError', {
                                    trainer: p.trainerName,
                                    rank: nextPromoteRankLabel,
                                  }),
                              ),
                              'error',
                            );
                            return;
                          }
                          showMasterToast(
                            t('master.players.roster.promoteSuccess', {
                              trainer: p.trainerName,
                              rank: nextPromoteRankLabel,
                            }),
                          );
                        });
                      }}
                      className="pr-btn-compact inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/65 bg-[var(--pr-chip-gold-bg)] px-2 py-1 font-bold text-[var(--pr-accent-gold-text)] transition-colors hover:bg-[var(--pr-accent-gold)]/25 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <RankIcon rank={nextPromoteRank} size={13} />
                      <span>
                        {t('master.players.promoReady', {
                          rank: nextPromoteRankLabel,
                        })}
                      </span>
                    </button>
                  )}
                </div>

                {/* Azioni Ispezione / Modifica Master (Blocco 3.1-D) */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      setInspectorTarget({
                        playerId: p.playerId,
                        initialTab: 'team',
                      })
                    }
                    className="pr-btn-secondary px-2.5 py-1 text-xs"
                  >
                    <PokeballIcon
                      size={13}
                      className="text-[var(--pr-accent-sky)]"
                    />
                    <span>
                      {t('master.players.roster.teamAndPcBox')} (
                      <span className="font-mono-num">
                        {(p.team ?? []).length}/6 • {(p.pcBox ?? []).length}{' '}
                        {t('master.players.roster.boxWord')}
                      </span>
                      )
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setInspectorTarget({
                        playerId: p.playerId,
                        initialTab: 'trainer',
                      })
                    }
                    className="pr-btn-secondary px-2.5 py-1 text-xs"
                  >
                    <ClipboardList
                      className="h-3.5 w-3.5 text-[var(--pr-accent-gold)]"
                      aria-hidden="true"
                    />
                    <span>{t('master.players.roster.sheetAndBag')}</span>
                  </button>
                </div>

                {(p.team ?? []).length === 0 ? (
                  <p className="text-xs text-[var(--pr-text-subtle)]">
                    {t('master.players.roster.noActivePokemon')}
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {(p.team ?? []).map((pkmn) => {
                      const sp = data.speciesMap[pkmn.speciesId];
                      const stats = sp
                        ? calculateDerivedStats(pkmn, sp, activeDefenseMode)
                        : null;
                      const maxHp = stats?.maxHp ?? pkmn.currentHp;
                      const refId = makeCombatantRef(
                        p.playerId,
                        pkmn.instanceId,
                      );
                      const statuses = Array.isArray(pkmn.statuses)
                        ? pkmn.statuses
                        : [];
                      return (
                        <li
                          key={pkmn.instanceId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setInspectorTarget({
                                playerId: p.playerId,
                                initialTab: 'team',
                                initialPokemonKey: `team:${pkmn.instanceId}`,
                              })
                            }
                            title={t('master.players.roster.inspectPokemonTitle', {
                              pokemon: pkmn.nickname,
                              trainer: p.trainerName,
                            })}
                            className="pr-target-min flex min-w-0 flex-1 flex-wrap items-center gap-2 rounded-md px-1 py-0.5 text-left transition-colors hover:bg-[var(--pr-surface-hover)]"
                          >
                            <PokemonSprite
                              species={sp}
                              speciesId={pkmn.speciesId}
                              name={
                                getLocalizedSpeciesName(sp, lang) ||
                                pkmn.nickname
                              }
                              typeChart={data.typeChart}
                              size="xs"
                            />
                            <span className="truncate font-semibold text-[var(--pr-text)]">
                              {pkmn.nickname}
                            </span>
                            <RankBadge rank={pkmn.rank} />
                            <span className="font-mono-num inline-flex items-center gap-1 text-[var(--pr-text-muted)]">
                              <HpHeartIcon
                                size={11}
                                className="text-[var(--pr-accent-crimson-text)]"
                              />
                              <span>
                                {pkmn.currentHp}/{maxHp}
                              </span>
                              <span className="text-[var(--pr-text-subtle)]">
                                •
                              </span>
                              <WillShieldIcon
                                size={11}
                                className="text-[var(--pr-accent-violet)]"
                              />
                              <span>
                                {pkmn.currentWill}/{stats?.maxWill ?? pkmn.currentWill}
                              </span>
                              <span className="text-[var(--pr-text-subtle)]">
                                •
                              </span>
                              <span>
                                {t('master.players.roster.tpBadge', {
                                  tp: pkmn.trainingPoints,
                                })}
                              </span>
                            </span>
                            {statuses.length > 0 && (
                              <span className="flex flex-wrap items-center gap-1">
                                {statuses.map((st, idx) => (
                                  <span
                                    key={`${st.id}-${idx}`}
                                    className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold"
                                    style={{
                                      borderColor:
                                        'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                                      backgroundColor:
                                        'color-mix(in oklab, var(--pr-accent-crimson) 12%, transparent)',
                                      color: 'var(--pr-accent-crimson-text)',
                                    }}
                                  >
                                    <StatusIcon status={st.id} size={11} />
                                    <span>
                                      {getLocalizedStatusLabel(st.id, lang)}
                                    </span>
                                  </span>
                                ))}
                              </span>
                            )}
                          </button>
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              disabled={isActionBusy(`pkmn-pa:${refId}`)}
                              onClick={() => {
                                void runBusyAction(`pkmn-pa:${refId}`, async () => {
                                  const ok = await updateRoomPokemon(
                                    refId,
                                    (prev) => ({
                                      ...prev,
                                      trainingPoints: prev.trainingPoints + 1,
                                    }),
                                  );
                                  if (!ok) {
                                    showMasterToast(
                                      getLiveError(
                                        t('master.players.roster.addTpError'),
                                      ),
                                      'error',
                                    );
                                  }
                                });
                              }}
                              className="pr-btn-compact rounded border border-[var(--pr-accent-gold)]/35 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25 disabled:opacity-50"
                            >
                              {t('master.players.roster.addTpBtn')}
                            </button>
                            <button
                              type="button"
                              disabled={isActionBusy(`pkmn-hp:${refId}`)}
                              onClick={() => {
                                void runBusyAction(`pkmn-hp:${refId}`, async () => {
                                  const ok = await updateRoomPokemon(
                                    refId,
                                    (prev) => ({
                                      ...prev,
                                      currentHp: Math.max(0, prev.currentHp - 1),
                                    }),
                                  );
                                  if (!ok) {
                                    showMasterToast(
                                      getLiveError(
                                        t('master.players.roster.hpError'),
                                      ),
                                      'error',
                                    );
                                  }
                                });
                              }}
                              className="pr-btn-compact rounded border border-[var(--pr-accent-crimson)]/35 bg-[var(--pr-chip-crimson-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/25 disabled:opacity-50"
                            >
                              {t('master.players.roster.minusHpBtn')}
                            </button>
                            <button
                              type="button"
                              disabled={
                                !stats || isActionBusy(`pkmn-heal:${refId}`)
                              }
                              title={
                                !stats
                                  ? t(
                                      'master.players.roster.healMissingSpeciesTitle',
                                    )
                                  : t('master.players.roster.healTitle')
                              }
                              onClick={() => {
                                if (!stats) return;
                                void runBusyAction(
                                  `pkmn-heal:${refId}`,
                                  async () => {
                                    const ok = await updateRoomPokemon(
                                      refId,
                                      (prev) => ({
                                        ...prev,
                                        currentHp: maxHp,
                                        statuses: [],
                                      }),
                                    );
                                    if (!ok) {
                                      showMasterToast(
                                        getLiveError(
                                          t('master.players.roster.healError'),
                                        ),
                                        'error',
                                      );
                                    }
                                  },
                                );
                              }}
                              className="pr-btn-compact rounded border border-[var(--pr-accent-emerald)]/35 bg-[var(--pr-chip-emerald-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              {t('master.players.roster.healBtn')}
                            </button>
                            <button
                              type="button"
                              disabled={isActionBusy(`pkmn-att:${refId}`)}
                              onClick={() => {
                                void runBusyAction(
                                  `pkmn-att:${refId}`,
                                  async () => {
                                    const ok = await setRoomAttacker(refId);
                                    if (!ok) {
                                      showMasterToast(
                                        getLiveError(
                                          t(
                                            'master.players.roster.setAttackerError',
                                          ),
                                        ),
                                        'error',
                                      );
                                      return;
                                    }
                                    setActiveTab('arena');
                                  },
                                );
                              }}
                              className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-50"
                            >
                              {t('master.players.roster.attackerShort')}
                            </button>
                            <button
                              type="button"
                              disabled={isActionBusy(`pkmn-def:${refId}`)}
                              onClick={() => {
                                void runBusyAction(
                                  `pkmn-def:${refId}`,
                                  async () => {
                                    const ok = await setRoomDefender(refId);
                                    if (!ok) {
                                      showMasterToast(
                                        getLiveError(
                                          t(
                                            'master.players.roster.setDefenderError',
                                          ),
                                        ),
                                        'error',
                                      );
                                      return;
                                    }
                                    setActiveTab('arena');
                                  },
                                );
                              }}
                              className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-50"
                            >
                              {t('master.players.roster.defenderShort')}
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              );
            })}
          </div>
        </section>
      )}
                  </>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-4 text-xs text-[var(--pr-text-muted)]">
                    <div>
                      <p className="font-bold text-[var(--pr-text)]">
                        {t('master.players.roster.offlineTitle')}
                      </p>
                      <p className="mt-0.5 text-[var(--pr-text-muted)]">
                        {t('master.players.roster.offlineDesc')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRoomDialogOpen(true)}
                      className="rounded-lg border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-xs font-bold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25"
                    >
                      {t('master.players.roster.createLiveRoom')}
                    </button>
                  </div>
                )}
    </>
  );
}

export const MemoPlayersRosterPanel = memo(PlayersRosterPanel);
