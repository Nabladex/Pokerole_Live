import { useMemo } from 'react';
import type {
  PhysicalAttributeKey,
  PokemonInstance,
  PokemonSpecies,
} from '../../types';
import { ChevronDown } from 'lucide-react';
import {
  MAX_TOTAL_VITAMINS_PER_POKEMON,
  getEffectiveAttributeMax,
  getEffectiveAttributeMin,
  getEffectiveSocialAttributeMax,
  getEffectiveSocialAttributeMin,
  getInventoryCount,
  getSanitizedRareCandyBoost,
  type RareCandyTargetAttribute,
} from '../../engine';
import {
  getEnDataOverlay,
  getLocalizedAttributeLabel,
  getLocalizedItemEffect,
  getLocalizedItemName,
  useI18n,
} from '../../i18n';
import { ContestCategoryIcon } from '../icons';
import { CheckboxField } from '../ui/CheckboxField';
import { CorebookStatRow } from './CorebookStatRow';
import {
  PHYSICAL_ATTR_KEYS,
  SOCIAL_ATTR_KEYS,
  getLocalizedPhysicalAttrs,
  getLocalizedSkillGroups,
  getLocalizedSocialAttrs,
} from './helpers';
import type { TeamTabCtx } from './useTeamTabController';

const RARE_CANDY_ATTR_KEYS: readonly RareCandyTargetAttribute[] = [
  ...PHYSICAL_ATTR_KEYS,
  ...SOCIAL_ATTR_KEYS,
];

function isPhysicalAttrKey(
  key: RareCandyTargetAttribute,
): key is PhysicalAttributeKey {
  return (
    key === 'strength' ||
    key === 'dexterity' ||
    key === 'vitality' ||
    key === 'special' ||
    key === 'insight'
  );
}

function getRareCandyAttrValue(
  pokemon: PokemonInstance,
  key: RareCandyTargetAttribute,
): number {
  return isPhysicalAttrKey(key)
    ? (pokemon.attributes[key] ?? 1)
    : (pokemon.socialAttributes?.[key] ?? 1);
}

interface EditorStatsSectionProps {
  ctx: TeamTabCtx;
  selectedPokemon: PokemonInstance;
  selectedSpecies: PokemonSpecies;
  spending: NonNullable<TeamTabCtx['spending']>;
}

export function EditorStatsSection({ ctx, selectedPokemon, selectedSpecies, spending }: EditorStatsSectionProps) {
  const { lang, dataOverlayVersion, t } = useI18n();
  const enOverlay = useMemo(() => {
    void dataOverlayVersion;
    return getEnDataOverlay();
  }, [dataOverlayVersion]);
  const physicalAttrs = useMemo(() => getLocalizedPhysicalAttrs(lang), [lang]);
  const socialAttrs = useMemo(() => getLocalizedSocialAttrs(lang), [lang]);
  const skillGroups = useMemo(() => getLocalizedSkillGroups(lang), [lang]);
  const {
    editAccordions,
    effectiveMasterVitaminOverride,
    handleChangeAttr,
    handleChangeSkill,
    handleChangeSocial,
    handleQuickUseVitamin,
    isMasterControl,
    normalizedTrainer,
    ownedVitamins,
    rareCandyAttr,
    selectedVitaminsUsed,
    setMasterVitaminOverride,
    setRareCandyAttr,
    toggleEditAccordion,
    vitaminBusy,
  } = ctx;

  return (
    <>
          {/* Accordion 2: Attributi, Abilità & Statistiche Sociali */}
          <div className="pr-panel-inset overflow-hidden">
            <button
              type="button"
              onClick={() => toggleEditAccordion('stats')}
              aria-expanded={editAccordions.stats}
              className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--pr-surface-hover)]"
            >
              <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
                <span>{t('team.stats.accordionTitle')}</span>
                <span
                  className={`font-mono-num rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                    spending.attributePointsRemaining > 0 ||
                    spending.socialPointsRemaining > 0 ||
                    spending.skillPointsRemaining > 0
                      ? 'border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                      : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                  }`}
                >
                  {t('team.stats.remainingSummary', {
                    attr: spending.attributePointsRemaining,
                    social: spending.socialPointsRemaining,
                    skill: spending.skillPointsRemaining,
                  })}
                </span>
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[var(--pr-text-muted)] transition-transform ${
                  editAccordions.stats ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            {editAccordions.stats && (
              <div className="space-y-5 border-t border-[var(--pr-border)] p-3.5 sm:p-4">
          {/* Attributes & Social Attributes */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-[var(--pr-text)]">
                  {t('team.stats.physicalHeading')}
                </h2>
                <span
                  className={`font-mono-num rounded-md border px-2 py-0.5 text-xs font-semibold ${
                    spending.attributePointsRemaining > 0
                      ? 'border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                      : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                  }`}
                >
                  {t('team.stats.remainingCount', {
                    remaining: spending.attributePointsRemaining,
                    budget: spending.attributePointsBudget,
                  })}
                </span>
              </div>
              <div className="space-y-2">
                {physicalAttrs.map(({ key, label }) => {
                  const vitBoost = selectedPokemon.vitaminBoosts?.[key] ?? 0;
                  const rareCandyBoost =
                    selectedPokemon.rareCandyBoosts?.[key] ?? 0;
                  const bonusParts: string[] = [];
                  if (vitBoost > 0) bonusParts.push(`💊 +${vitBoost}`);
                  if (rareCandyBoost > 0) bonusParts.push(`🍬 +${rareCandyBoost}`);
                  return (
                    <CorebookStatRow
                      key={key}
                      label={label}
                      value={selectedPokemon.attributes[key]}
                      min={getEffectiveAttributeMin(
                        selectedPokemon,
                        selectedSpecies,
                        key,
                      )}
                      max={getEffectiveAttributeMax(
                        selectedSpecies,
                        selectedPokemon.rank,
                        key,
                        selectedPokemon,
                      )}
                      bonus={vitBoost + rareCandyBoost}
                      helperText={
                        bonusParts.length > 0
                          ? bonusParts.join(' · ')
                          : undefined
                      }
                      canIncrement={spending.attributePointsRemaining > 0}
                      onIncrement={() => handleChangeAttr(key, 1)}
                      onDecrement={() => handleChangeAttr(key, -1)}
                    />
                  );
                })}
              </div>
              {(ownedVitamins.length > 0 || selectedVitaminsUsed > 0) && (
                <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--pr-accent-emerald)]">
                      {t('team.stats.vitaminsCounter', {
                        used: selectedVitaminsUsed,
                        max: MAX_TOTAL_VITAMINS_PER_POKEMON,
                      })}
                    </span>
                    {isMasterControl && ownedVitamins.length > 0 && (
                      <CheckboxField
                        checked={effectiveMasterVitaminOverride}
                        onChange={(e) =>
                          setMasterVitaminOverride(e.target.checked)
                        }
                        gap="1.5"
                        accentClassName="accent-[var(--pr-accent-gold)]"
                        className="text-[11px] text-[var(--pr-accent-gold)]"
                      >
                        <span>{t('team.editor.masterOverride')}</span>
                      </CheckboxField>
                    )}
                  </div>
                  {ownedVitamins.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {ownedVitamins.map((vit) => {
                        const qty = getInventoryCount(normalizedTrainer, vit.id);
                        const isRareCandy = Boolean(
                          vit.isRareCandy || vit.id === 'caramella-rara',
                        );
                        const vitName = getLocalizedItemName(vit, lang, enOverlay);
                        const vitEffect = getLocalizedItemEffect(vit, lang, enOverlay);
                        if (isRareCandy) {
                          return (
                            <div
                              key={vit.id}
                              className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-accent-gold)]/10 p-1"
                            >
                              <select
                                aria-label={t('team.stats.rareCandyAttrAria')}
                                value={rareCandyAttr}
                                onChange={(e) =>
                                  setRareCandyAttr(
                                    e.target.value as RareCandyTargetAttribute,
                                  )
                                }
                                disabled={vitaminBusy}
                                className="min-h-6 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text)] focus:border-[var(--pr-accent-gold)] disabled:opacity-40"
                              >
                                {RARE_CANDY_ATTR_KEYS.map((key) => {
                                  const curVal = getRareCandyAttrValue(
                                    selectedPokemon,
                                    key,
                                  );
                                  return (
                                    <option key={key} value={key}>
                                      {getLocalizedAttributeLabel(key, lang)} (
                                      {curVal}→{curVal + 1})
                                    </option>
                                  );
                                })}
                              </select>
                              <button
                                type="button"
                                disabled={vitaminBusy}
                                onClick={() =>
                                  void handleQuickUseVitamin(vit, rareCandyAttr)
                                }
                                title={vitEffect}
                                className="pr-target-min inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-accent-gold)]/20 disabled:opacity-40"
                              >
                                <span>{vitName}</span>
                                <span className="font-mono-num text-[var(--pr-accent-gold-text)]">
                                  ×{qty}
                                </span>
                              </button>
                            </div>
                          );
                        }
                        return (
                          <button
                            key={vit.id}
                            type="button"
                            disabled={vitaminBusy}
                            onClick={() => void handleQuickUseVitamin(vit)}
                            title={vitEffect}
                            className="pr-target-min inline-flex items-center gap-1 rounded-lg border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-accent-emerald)]/20 disabled:opacity-40"
                          >
                            <span>{vitName}</span>
                            <span className="font-mono-num text-[var(--pr-accent-emerald-text)]">
                              ×{qty}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-[var(--pr-text)]">
                  {t('summary.socialAttributesHeading')}
                </h2>
                <span
                  className={`font-mono-num rounded-md border px-2 py-0.5 text-xs font-semibold ${
                    spending.socialPointsRemaining > 0
                      ? 'border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                      : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                  }`}
                >
                  {t('team.stats.remainingCount', {
                    remaining: spending.socialPointsRemaining,
                    budget: spending.socialPointsBudget,
                  })}
                </span>
              </div>
              <div className="space-y-2">
                {socialAttrs.map(({ key, label }) => {
                  const rareCandyBoost = getSanitizedRareCandyBoost(
                    selectedPokemon,
                    key,
                  );
                  return (
                    <CorebookStatRow
                      key={key}
                      label={label}
                      icon={
                        <ContestCategoryIcon
                          category={key}
                          size={15}
                          className="text-[var(--pr-accent-teal)]"
                          title={label}
                        />
                      }
                      value={selectedPokemon.socialAttributes?.[key] ?? 1}
                      min={getEffectiveSocialAttributeMin(selectedPokemon, key)}
                      max={getEffectiveSocialAttributeMax(
                        selectedPokemon.rank,
                        key,
                        selectedPokemon,
                      )}
                      bonus={rareCandyBoost}
                      helperText={
                        rareCandyBoost > 0 ? `🍬 +${rareCandyBoost}` : undefined
                      }
                      canIncrement={spending.socialPointsRemaining > 0}
                      onIncrement={() => handleChangeSocial(key, 1)}
                      onDecrement={() => handleChangeSocial(key, -1)}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          {/* Skills */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[var(--pr-text)]">
                {t('team.stats.skillsHeading', { limit: spending.skillLimit })}
              </h2>
              <span
                className={`font-mono-num rounded-md border px-2 py-0.5 text-xs font-semibold ${
                  spending.skillPointsRemaining > 0
                    ? 'border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                    : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                }`}
              >
                {t('team.stats.pointsRemainingCount', {
                  remaining: spending.skillPointsRemaining,
                  budget: spending.skillPointsBudget,
                })}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {skillGroups.map((group) => (
                <div key={group.title} className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                    {group.title}
                  </h3>
                  {group.items.map(({ key, label }) => (
                    <CorebookStatRow
                      key={key}
                      label={label}
                      value={selectedPokemon.skills?.[key] ?? 0}
                      min={0}
                      max={spending.skillLimit}
                      canIncrement={spending.skillPointsRemaining > 0}
                      onIncrement={() => handleChangeSkill(key, 1)}
                      onDecrement={() => handleChangeSkill(key, -1)}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>

              </div>
            )}
          </div>

    </>
  );
}
