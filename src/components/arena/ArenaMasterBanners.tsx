import { memo } from 'react';
import { Sparkles, Zap } from 'lucide-react';
import { calculateDerivedStats } from '../../engine';
import {
  getLocalizedAbilityName,
  getLocalizedRankLabel,
  getLocalizedStatModifierLabel,
  getLocalizedTerrainLabel,
  getLocalizedWeatherLabel,
  useI18n,
  type AppLanguage,
  type TranslationKey,
  type TranslationParams,
} from '../../i18n';
import type { PendingEntryAbilityPrompt } from '../../types';
import { PokemonSprite } from '../PokemonSprite';
import { RankBadge } from '../RankBadge';
import { CheckboxField } from '../ui/CheckboxField';
import type { ArenaMasterBannersCtx } from './masterUiTypes';

function resolveEntryAbilitySummary(
  prompt: PendingEntryAbilityPrompt,
  lang: AppLanguage,
  t: (key: TranslationKey, params?: TranslationParams) => string,
): string {
  if (lang === 'it') {
    return prompt.summaryIt;
  }
  switch (prompt.effectKind) {
    case 'weather':
      return t('masterArena.banners.entryEffect.weather', {
        weather: getLocalizedWeatherLabel(prompt.weather ?? 'none', lang),
        rounds: prompt.weatherRounds ?? 5,
      });
    case 'terrain':
      return t('masterArena.banners.entryEffect.terrain', {
        terrain: getLocalizedTerrainLabel(prompt.terrain ?? 'none', lang),
        rounds: prompt.terrainRounds ?? 5,
      });
    case 'intimidate':
      return prompt.targetRefIds && prompt.targetRefIds.length === 0
        ? t('masterArena.banners.entryEffect.intimidateImmune')
        : t('masterArena.banners.entryEffect.intimidate');
    case 'download': {
      const boostedStat = prompt.statBoost?.strength ? 'strength' : 'special';
      return t('masterArena.banners.entryEffect.download', {
        stat: getLocalizedStatModifierLabel(boostedStat, lang),
      });
    }
    case 'intrepid-sword':
      return t('masterArena.banners.entryEffect.intrepidSword');
    case 'dauntless-shield':
      return t('masterArena.banners.entryEffect.dauntlessShield');
    case 'pressure':
      return t('masterArena.banners.entryEffect.pressure');
    case 'frisk':
      return t('masterArena.banners.entryEffect.frisk');
    case 'trace':
      return t('masterArena.banners.entryEffect.trace');
    case 'imposter':
      return t('masterArena.banners.entryEffect.imposter');
    case 'orichalcum-pulse':
      return t('masterArena.banners.entryEffect.orichalcumPulse');
    case 'hadron-engine':
      return t('masterArena.banners.entryEffect.hadronEngine');
  }
}

export const ArenaMasterBanners = memo(function ArenaMasterBanners({
  ctx,
}: {
  ctx: ArenaMasterBannersCtx;
}) {
  const { lang, t } = useI18n();
  const {
    data,
    trainer,
    isLive,
    activeDefenseMode,
    activeWeather,
    activeBattlefield,
    pendingEntryAbilities,
    victoryFormOverrides,
    setVictoryFormOverrides,
    koNpcPrompt,
    roomPlayersList,
    defaultVictoryPlayerIds,
    victoryCandidate,
    dismissedVictoryKey,
    setDismissedVictoryKey,
    setMultiKoSelections,
    victoryBusy,
    entryAbilityBusyId,
    multiKoBusy,
    combatantsById,
    battleSides,
    multiKoQueue,
    effectiveMultiKoSelections,
    handleApplyPendingEntryAbility,
    handleDismissPendingEntryAbility,
    handleDeployNpcReplacement,
    handleCompleteBattleWithRewards,
    handleDeployAllMultiKoReplacements,
  } = ctx;

  return (
    <>
      {/* Toast 1-clic Abilità d'Ingresso (Blocco 2.2-D & 2.4-C Multi-Nemico) */}
      {pendingEntryAbilities.length > 0 && (
        <section
          aria-label={t('masterArena.banners.entryAbilitiesAria')}
          className="space-y-2"
        >
          {pendingEntryAbilities.map((prompt) => {
            const multiTargetNames =
              prompt.targetRefIds && prompt.targetRefIds.length > 1
                ? prompt.targetRefIds
                    .map((id) => combatantsById[id]?.nickname ?? id)
                    .join(', ')
                : null;
            const abilityLabel = getLocalizedAbilityName(
              data.abilitiesMap[prompt.abilityId] ?? {
                id: prompt.abilityId,
                name: prompt.abilityNameIt,
                nameIt: prompt.abilityNameIt,
              },
              lang,
            );
            const entrySummary = resolveEntryAbilitySummary(prompt, lang, t);
            return (
              <div
                key={prompt.id}
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-4 py-2.5 text-xs text-[var(--pr-accent-gold-text)] shadow-sm"
              >
                <div className="flex items-center gap-2">
                  <Sparkles
                    className="h-4 w-4 shrink-0 text-[var(--pr-accent-gold)]"
                    aria-hidden="true"
                  />
                  <span>
                    ✨ <strong>{prompt.pokemonName}</strong>{' '}
                    {t('masterArena.banners.entersWith')}{' '}
                    <strong>{abilityLabel}</strong> → {entrySummary}
                    {multiTargetNames && (
                      <span className="ml-1.5 inline-flex items-center rounded-md border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold-text)]">
                        {t('masterArena.banners.onTargets', {
                          targets: multiTargetNames,
                        })}
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={entryAbilityBusyId !== null}
                    onClick={() => void handleApplyPendingEntryAbility(prompt.id)}
                    className="pr-btn-compact rounded-lg bg-[var(--pr-accent-gold)] px-3 py-1 text-xs font-bold text-[var(--pr-on-gold)] transition-colors hover:bg-[var(--pr-accent-gold)]/90 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {t('masterArena.banners.apply')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDismissPendingEntryAbility(prompt.id)}
                    className="pr-btn-compact rounded-lg border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-surface-inset)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-accent-gold-text)] transition-colors hover:bg-[var(--pr-accent-gold)]/20"
                  >
                    {t('masterArena.banners.dismiss')}
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Banner non bloccante 1-Clic Subentro Multi-KO (Blocco 2.4-C) */}
      {(multiKoQueue.length >= 2 ||
        (battleSides.format !== '1v1' &&
          multiKoQueue.some((slot) => slot.candidateRefIds.length > 0))) && (
        <section
          aria-label={t('masterArena.banners.multiKoAria')}
          className="space-y-3 rounded-2xl border border-[var(--pr-accent-crimson)]/55 bg-[var(--pr-accent-crimson)]/15 p-4 text-xs text-[var(--pr-accent-crimson-text)] shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-[var(--pr-accent-crimson-text)]">
              {t('masterArena.banners.multiKoTitle', {
                count: multiKoQueue.length,
              })}
            </div>
            <button
              type="button"
              disabled={
                multiKoBusy ||
                !multiKoQueue.some(
                  (slot) =>
                    effectiveMultiKoSelections[slot.koRefId] &&
                    effectiveMultiKoSelections[slot.koRefId] !== '__none__',
                )
              }
              onClick={() => void handleDeployAllMultiKoReplacements()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-crimson)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-crimson)] transition-colors hover:bg-[var(--pr-accent-crimson-hover)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('masterArena.banners.deployAllReplacements')}</span>
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {multiKoQueue.map((slot) => {
              const selectedVal =
                effectiveMultiKoSelections[slot.koRefId] ?? '__none__';
              const usedByOtherSlots = new Set<string>();
              for (const other of multiKoQueue) {
                if (other.koRefId === slot.koRefId || other.side !== slot.side) {
                  continue;
                }
                const otherVal = effectiveMultiKoSelections[other.koRefId];
                if (otherVal && otherVal !== '__none__') {
                  usedByOtherSlots.add(otherVal);
                }
              }
              return (
                <div
                  key={`mko-slot-${slot.koRefId}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-crimson)]/35 bg-[var(--pr-surface-inset)]/90 px-3 py-2"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        slot.side === 'ally'
                          ? 'bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                          : 'bg-[var(--pr-accent-crimson)]/20 text-[var(--pr-accent-crimson-text)]'
                      }`}
                    >
                      {slot.side === 'ally'
                        ? t('masterArena.banners.sideAlly')
                        : t('masterArena.banners.sideFoe')}
                    </span>
                    <span className="font-semibold text-[var(--pr-accent-crimson-text)]">
                      💀 {slot.koName}
                    </span>
                  </div>
                  <select
                    aria-label={t('masterArena.banners.replacementSelectAria', {
                      name: slot.koName,
                    })}
                    value={selectedVal}
                    onChange={(e) =>
                      setMultiKoSelections((prev) => ({
                        ...prev,
                        [slot.koRefId]: e.target.value,
                      }))
                    }
                    className="min-h-6 rounded-lg border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-surface)] px-2.5 py-1 text-xs font-medium text-[var(--pr-text)]"
                  >
                    {slot.candidateRefIds.map((candId) => {
                      const candMon = combatantsById[candId];
                      const isTakenByOther = usedByOtherSlots.has(candId);
                      return (
                        <option
                          key={candId}
                          value={candId}
                          disabled={isTakenByOther}
                        >
                          {candMon
                            ? t('masterArena.banners.candidateOptionHp', {
                                name: candMon.nickname,
                                hp: candMon.currentHp,
                              })
                            : candId}
                          {isTakenByOther
                            ? t('masterArena.banners.alreadySelectedSuffix')
                            : ''}
                        </option>
                      );
                    })}
                    <option value="__none__">
                      {t('masterArena.banners.leaveEmptyOption')}
                    </option>
                  </select>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Banner non bloccante: KO Squadra PNG → Cambio 1-clic (Blocco 2.2-D) */}
      {koNpcPrompt && (
        <section
          aria-label={t('masterArena.banners.npcKoAria')}
          className="space-y-2.5 rounded-2xl border border-[var(--pr-accent-crimson)]/55 bg-[var(--pr-accent-crimson)]/15 p-4 text-xs text-[var(--pr-accent-crimson-text)] shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-[var(--pr-accent-crimson-text)]">
              {t('masterArena.banners.npcKoTitle', {
                pokemon: koNpcPrompt.koPokemon.nickname,
                trainer: koNpcPrompt.npcTrainer.name,
                alive: koNpcPrompt.aliveMembers.length,
                total: koNpcPrompt.totalCount,
              })}
            </div>
            <RankBadge rank={koNpcPrompt.npcTrainer.rank} />
          </div>
          <div className="flex flex-wrap gap-2">
            {koNpcPrompt.aliveMembers.map((member) => {
              const memberSp = data.speciesMap[member.speciesId];
              const memberDerived = memberSp
                ? calculateDerivedStats(member, memberSp, activeDefenseMode, undefined, {
                    weather: activeWeather,
                    terrain: activeBattlefield.terrain,
                    tailwindActive:
                      koNpcPrompt.side === 'attacker'
                        ? (activeBattlefield.attackerTailwindRounds ?? 0) > 0
                        : (activeBattlefield.defenderTailwindRounds ?? 0) > 0,
                  })
                : null;
              const maxHp = memberDerived?.maxHp ?? Math.max(member.currentHp, 1);
              return (
                <button
                  key={member.instanceId}
                  type="button"
                  onClick={() =>
                    void handleDeployNpcReplacement(
                      koNpcPrompt.npcTrainer,
                      member,
                      koNpcPrompt.side,
                      koNpcPrompt.koRefId,
                    )
                  }
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-surface)] px-3 py-1.5 text-left text-xs text-[var(--pr-text)] transition-colors hover:border-[var(--pr-accent-crimson)] hover:bg-[var(--pr-accent-crimson)]/20"
                >
                  {memberSp && (
                    <PokemonSprite
                      species={memberSp}
                      typeChart={data.typeChart}
                      size="sm"
                    />
                  )}
                  <div className="flex flex-col">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold">{member.nickname}</span>
                      <RankBadge rank={member.rank} />
                    </div>
                    <span className="font-mono-num text-[11px] text-[var(--pr-accent-emerald-text)]">
                      {t('masterArena.banners.hpRatio', {
                        current: member.currentHp,
                        max: maxHp,
                      })}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Card non bloccante: Fine Lotta & Ricompense (Blocco 2.2-D) */}
      {victoryCandidate &&
        victoryCandidate.key !== dismissedVictoryKey &&
        (() => {
          const isMatchingForm =
            victoryFormOverrides?.key === victoryCandidate.key;
          const moneyVal = isMatchingForm
            ? victoryFormOverrides.money
            : victoryCandidate.summary.suggestedMoney;
          const tpVal = isMatchingForm
            ? victoryFormOverrides.tp
            : victoryCandidate.summary.suggestedTrainingPoints;
          const cleanArenaVal = isMatchingForm
            ? victoryFormOverrides.cleanArena
            : true;
          const selectedPlayerIds = isMatchingForm
            ? victoryFormOverrides.selectedPlayerIds
            : defaultVictoryPlayerIds;

          const updateVictoryForm = (
            patch: Partial<{
              money: number;
              tp: number;
              cleanArena: boolean;
              selectedPlayerIds: string[];
            }>,
          ) => {
            setVictoryFormOverrides({
              key: victoryCandidate.key,
              money: patch.money ?? moneyVal,
              tp: patch.tp ?? tpVal,
              cleanArena: patch.cleanArena ?? cleanArenaVal,
              selectedPlayerIds: patch.selectedPlayerIds ?? selectedPlayerIds,
            });
          };

          const toggleRecipientPlayer = (pid: string) => {
            const exists = selectedPlayerIds.includes(pid);
            const next = exists
              ? selectedPlayerIds.filter((id) => id !== pid)
              : [...selectedPlayerIds, pid];
            updateVictoryForm({ selectedPlayerIds: next });
          };

          return (
            <section
              aria-label={t('masterArena.banners.victoryAria')}
              className="space-y-3 rounded-2xl border border-[var(--pr-accent-emerald)]/55 bg-[var(--pr-chip-emerald-bg)] p-4 text-xs text-[var(--pr-accent-emerald-text)] shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[var(--pr-accent-emerald-text)]">
                    {t('masterArena.banners.victoryTitle')}
                  </h2>
                  <p className="text-[11px] text-[var(--pr-accent-emerald-text)]">
                    {victoryCandidate.reasonLabel}
                    {victoryCandidate.summary.npcRank
                      ? t('masterArena.banners.npcRankSuffix', {
                          rank: getLocalizedRankLabel(
                            victoryCandidate.summary.npcRank,
                            lang,
                          ),
                        })
                      : ''}
                  </p>
                </div>
                <span className="rounded-md border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-emerald-text)]">
                  {victoryCandidate.summary.encounterKind === 'npc'
                    ? t('masterArena.banners.encounterNpc')
                    : t('masterArena.banners.encounterWild')}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
                    {t('masterArena.banners.pokedollarsLabel')}
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    value={moneyVal}
                    onChange={(e) =>
                      updateVictoryForm({
                        money: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="font-mono-num rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-gold)]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
                    {t('masterArena.banners.tpLabel')}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={1}
                    value={tpVal}
                    onChange={(e) =>
                      updateVictoryForm({
                        tp: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="font-mono-num rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-sky)]"
                  />
                </label>

                <div className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
                    {t('masterArena.banners.recipientsLabel')}
                  </span>
                  {isLive && roomPlayersList.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {roomPlayersList.map((p) => {
                        const checked = selectedPlayerIds.includes(p.playerId);
                        return (
                          <button
                            key={p.playerId}
                            type="button"
                            onClick={() => toggleRecipientPlayer(p.playerId)}
                            className={`pr-btn-compact rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                              checked
                                ? 'border-[var(--pr-accent-emerald)]/70 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                                : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                            }`}
                          >
                            {checked ? '✓ ' : ''}
                            {p.trainerName}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-[11px] text-[var(--pr-text)]">
                      {t('masterArena.banners.localRecipientSummary', {
                        trainer:
                          trainer.name || t('arena.idle.subjectTrainer'),
                        count:
                          victoryCandidate.summary.participantPokemonIds.length,
                      })}
                    </div>
                  )}
                </div>
              </div>

              <CheckboxField
                checked={cleanArenaVal}
                onChange={(e) =>
                  updateVictoryForm({ cleanArena: e.target.checked })
                }
                accentClassName="accent-[var(--pr-accent-emerald)]"
                className="text-[11px] text-[var(--pr-text)]"
              >
                <span>{t('masterArena.banners.cleanArenaCheckbox')}</span>
              </CheckboxField>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={victoryBusy || (isLive && selectedPlayerIds.length === 0)}
                  onClick={() =>
                    void handleCompleteBattleWithRewards(
                      {
                        grantRewards: true,
                        moneyDelta: moneyVal,
                        trainingPointsDelta: tpVal,
                        grantVictory: victoryCandidate.summary.grantVictory,
                        ...(isLive
                          ? { targetPlayerIds: selectedPlayerIds }
                          : {}),
                        participantPokemonIds:
                          victoryCandidate.summary.participantPokemonIds,
                        cleanArena: cleanArenaVal,
                        logMessage: t('masterArena.banners.victoryLogMessage', {
                          reason: victoryCandidate.reasonLabel,
                          money: moneyVal,
                          tp: tpVal,
                        }),
                      },
                      victoryCandidate.key,
                    )
                  }
                  className="rounded-lg bg-[var(--pr-accent-emerald)] px-3.5 py-1.5 text-xs font-bold text-[var(--pr-on-emerald)] transition-colors hover:bg-[var(--pr-accent-emerald)]/90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {t('masterArena.banners.grantAndClose')}
                </button>
                <button
                  type="button"
                  disabled={victoryBusy}
                  onClick={() =>
                    void handleCompleteBattleWithRewards(
                      {
                        grantRewards: false,
                        cleanArena: true,
                        logMessage: t('masterArena.banners.cleanOnlyLogMessage'),
                      },
                      victoryCandidate.key,
                    )
                  }
                  className="rounded-lg border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-sky-text)] transition-colors hover:bg-[var(--pr-accent-sky)]/25 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {t('masterArena.banners.cleanOnly')}
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedVictoryKey(victoryCandidate.key)}
                  className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-text-muted)] transition-colors hover:bg-[var(--pr-surface-hover)]"
                >
                  {t('masterArena.banners.continueScene')}
                </button>
              </div>
            </section>
          );
        })()}
    </>
  );
});
