import { memo } from 'react';
import {
  type QuickNpcCategory,
  type QuickNpcProfile,
  RANK_ORDER,
  type TravelComplication,
  createSecretMasterRoll,
  generateQuickLootForRank,
  generateQuickNpcProfile,
  generateTravelComplication,
} from '../../engine';
import {
  formatLocalizedNumber,
  getLanguage,
  getLocalizedItemName,
  getLocalizedRankLabel,
  getLocalizedSceneEnvironmentLabel,
  translate,
  useI18n,
  type AppLanguage,
  type TranslationKey,
  type TranslationParams,
} from '../../i18n';
import type { RankId, SceneEnvironmentId } from '../../types';
import { D6SuccessIcon } from '../icons';
import { EyeOff, RefreshCw } from 'lucide-react';
import type { MasterTabCtx } from './useMasterTabController';

const QUICK_NPC_ROLE_EN: Readonly<Record<string, string>> = {
  'Allenatore Rivale': 'Rival Trainer',
  'Avventuriero di Percorso': 'Route Adventurer',
  'Cacciatore di Coleotteri': 'Bug Catcher',
  'Ranger Esploratore': 'Scout Ranger',
  'Specialista Lotta': 'Battle Specialist',
  'Coordinatore Itinerante': 'Traveling Coordinator',
  'Capopalestra Locale': 'Local Gym Leader',
  'Supervisore della Lega': 'League Supervisor',
  'Ufficiale Team Rivale': 'Rival Team Officer',
  'Custode del Santuario': 'Shrine Guardian',
  'Maestro di Dojo': 'Dojo Master',
  'Ricercatore sul Campo': 'Field Researcher',
  'Mercante Girovago': 'Wandering Merchant',
  'Allevatore di Bacche': 'Berry Grower',
  'Artigiano di Poké Ball': 'Poké Ball Crafter',
  'Guida Alpina / Marina': 'Mountain / Sea Guide',
  'Giornalista Pokémon': 'Pokémon Journalist',
  Viaggiatore: 'Traveler',
};

const QUICK_NPC_TRAIT_EN: Readonly<Record<string, string>> = {
  'Annota tutto su un taccuino logoro.':
    'Jots everything down in a worn notebook.',
  'Offre sempre tè di Bacche prima di parlare d’affari.':
    'Always offers Berry tea before talking business.',
  'Viaggia con un Pokémon fuori dalla Ball sulla spalla.':
    'Travels with a Pokémon out of its Ball on their shoulder.',
  'Parla a bassa voce ma osserva ogni dettaglio.':
    'Speaks softly but notices every detail.',
  'Sfida chiunque abbia almeno una Medaglia.':
    'Challenges anyone who has at least one Badge.',
  'Conosce una scorciatoia locale ma chiede un piccolo favore.':
    'Knows a local shortcut but asks for a small favor.',
  'Ha appena perso una mappa o uno strumento importante.':
    'Just lost an important map or item.',
  'È superstizioso sul meteo e sui Pokémon Spettro.':
    'Superstitious about the weather and Ghost-type Pokémon.',
  Determinato: 'Determined',
};

interface LocalizedTravelFields {
  title: string;
  description: string;
  suggestedCheck: string;
}

const TRAVEL_COMPLICATION_EN: Readonly<Record<string, LocalizedTravelFields>> = {
  'collapsed-bridge': {
    title: 'Damaged Rope Bridge',
    description:
      'Planks on the bridge across the stream have given way: the party must repair it or find a safe ford.',
    suggestedCheck: 'Insight + Crafts or Athletic',
  },
  'sudden-storm': {
    title: 'Sudden Downpour',
    description:
      'A storm front cuts visibility and soaks supplies unless the group finds shelter.',
    suggestedCheck: 'Insight + Nature',
  },
  'territorial-swarm': {
    title: 'Territorial Swarm',
    description:
      'Scarred trees and buzzing warn that a group of wild Pokémon is defending the trail.',
    suggestedCheck: 'Dexterity + Stealth or Cute + Empathy',
  },
  'stranded-merchant': {
    title: 'Stuck Merchant Cart',
    description:
      'A traveling merchant has a bogged wheel and promises a discount or supplies to anyone who helps.',
    suggestedCheck: 'Strength + Athletic (with Pokémon help allowed)',
  },
  'lost-pokemon-tracks': {
    title: 'Unusual Fresh Tracks',
    description:
      'Fresh footprints veer off the trail toward a hidden clearing or alcove with possible resources.',
    suggestedCheck: 'Insight + Alert or Nature',
  },
  'abandoned-camp': {
    title: 'Hastily Abandoned Camp',
    description:
      'Embers are still warm and a half-packed bag lies on the ground: someone fled moments ago.',
    suggestedCheck: 'Clever + Alert',
  },
  'cave-rockfall': {
    title: 'Tunnel Rockfall',
    description:
      'Unstable boulders block the main passage; loud noises could trigger another collapse.',
    suggestedCheck: 'Strength + Athletic or Insight + Nature',
  },
  'cave-maze': {
    title: 'Echoing Forked Tunnels',
    description:
      'Three identical passages and misleading drafts threaten to cost hours of travel.',
    suggestedCheck: 'Insight + Nature or Alert',
  },
  'water-current': {
    title: 'Strong Cross-Current',
    description:
      'A sudden whirlpool or riptide pushes boats and swimmers off course.',
    suggestedCheck: 'Strength + Athletic or Insight + Nature',
  },
  'sea-fog': {
    title: 'Dense Fog Bank',
    description:
      'A damp shroud erases visual landmarks along the coast or open water.',
    suggestedCheck: 'Insight + Alert',
  },
  'fallback-complication': {
    title: 'Travel Complication',
    description: 'An obstacle slows down the journey.',
    suggestedCheck: 'Nature',
  },
};

function getLocalizedQuickNpcFields(
  profile: QuickNpcProfile,
  lang: AppLanguage,
): { role: string; trait: string } {
  if (lang === 'en') {
    return {
      role: QUICK_NPC_ROLE_EN[profile.roleIt] ?? profile.roleIt,
      trait: QUICK_NPC_TRAIT_EN[profile.traitIt] ?? profile.traitIt,
    };
  }
  return { role: profile.roleIt, trait: profile.traitIt };
}

function getLocalizedTravelFields(
  complication: TravelComplication,
  lang: AppLanguage,
): LocalizedTravelFields {
  if (lang === 'en') {
    const en = TRAVEL_COMPLICATION_EN[complication.id];
    if (en) return en;
  }
  return {
    title: complication.titleIt,
    description: complication.descriptionIt,
    suggestedCheck: complication.suggestedCheckIt,
  };
}

// Legacy unit tests (e.g. NpcEditorPanel.test.tsx) invoke ToolkitGeneratorsPanel(props)
// directly as a plain function outside React; calling useI18n via a local reference keeps
// hook execution unconditional during React renders while falling back safely outside React.
function useToolkitGeneratorsI18n(): {
  lang: AppLanguage;
  t: (key: TranslationKey, params?: TranslationParams) => string;
} {
  const readI18n = useI18n;
  try {
    return readI18n();
  } catch {
    const lang = getLanguage();
    return {
      lang,
      t: (key: TranslationKey, params?: TranslationParams) =>
        translate(key, params, lang),
    };
  }
}

export type ToolkitGeneratorsPanelProps = Pick<
  MasterTabCtx,
  | 'activeSceneClock'
  | 'appendCombatLog'
  | 'appendRoomLog'
  | 'data'
  | 'getLiveError'
  | 'handleExecuteGroupReward'
  | 'handleResetNpcEditor'
  | 'isActionBusy'
  | 'isLive'
  | 'lootRank'
  | 'lootResult'
  | 'openMasterSection'
  | 'quickNpcCat'
  | 'quickNpcResult'
  | 'runBusyAction'
  | 'secretLabel'
  | 'secretPool'
  | 'secretRolls'
  | 'setLootRank'
  | 'setLootResult'
  | 'setNpcName'
  | 'setNpcNotes'
  | 'setNpcTitle'
  | 'setQuickNpcCat'
  | 'setQuickNpcResult'
  | 'setSecretLabel'
  | 'setSecretPool'
  | 'setSecretRolls'
  | 'setTravelEnvFilter'
  | 'setTravelResult'
  | 'showMasterToast'
  | 'travelEnvFilter'
  | 'travelResult'
>;

export function ToolkitGeneratorsPanel({
  activeSceneClock,
  appendCombatLog,
  appendRoomLog,
  data,
  getLiveError,
  handleExecuteGroupReward,
  handleResetNpcEditor,
  isActionBusy,
  isLive,
  lootRank,
  lootResult,
  openMasterSection,
  quickNpcCat,
  quickNpcResult,
  runBusyAction,
  secretLabel,
  secretPool,
  secretRolls,
  setLootRank,
  setLootResult,
  setNpcName,
  setNpcNotes,
  setNpcTitle,
  setQuickNpcCat,
  setQuickNpcResult,
  setSecretLabel,
  setSecretPool,
  setSecretRolls,
  setTravelEnvFilter,
  setTravelResult,
  showMasterToast,
  travelEnvFilter,
  travelResult,
}: ToolkitGeneratorsPanelProps) {
  const { lang, t } = useToolkitGeneratorsI18n();
  const localizedNpc = quickNpcResult
    ? getLocalizedQuickNpcFields(quickNpcResult, lang)
    : null;
  const localizedTravel = travelResult
    ? getLocalizedTravelFields(travelResult, lang)
    : null;
  const localizedLootRank = lootResult
    ? getLocalizedRankLabel(lootResult.rank, lang)
    : '';
  const localizedLootItem = lootResult
    ? getLocalizedItemName(
        data.itemsMap[lootResult.itemId] ?? {
          id: lootResult.itemId,
          nameIt: lootResult.itemNameIt,
        },
        lang,
      )
    : '';
  const localizedLootMoney = lootResult
    ? formatLocalizedNumber(lootResult.money, undefined, lang)
    : '';

  return (
    <>
      {/* Blocco 4 (alpha-1.1.S): Toolkit Rapido del Master — 3 Micro-Generatori al Volo */}
      <section
        aria-label={t('master.toolkit.gen.sectionAria')}
        className="pr-card space-y-3 p-4 sm:p-5"
      >
        <div>
          <h2 className="font-display flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
            <D6SuccessIcon
              size={16}
              className="text-[var(--pr-accent-gold)]"
            />
            <span>{t('master.toolkit.gen.title')}</span>
          </h2>
          <p className="text-xs text-[var(--pr-text-muted)]">
            {t('master.toolkit.gen.subtitle')}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {/* 1. Nome & Spunto PNG */}
          <div className="space-y-2.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="quick-npc-cat"
                className="font-bold text-[var(--pr-text)]"
              >
                {t('master.toolkit.gen.npcHeading')}
              </label>
              <select
                id="quick-npc-cat"
                value={quickNpcCat}
                onChange={(e) =>
                  setQuickNpcCat(e.target.value as QuickNpcCategory)
                }
                className="min-h-6 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-[11px] text-[var(--pr-text)]"
              >
                <option value="any">{t('master.toolkit.gen.npcCat.any')}</option>
                <option value="trainer">
                  {t('master.toolkit.gen.npcCat.trainer')}
                </option>
                <option value="leader">
                  {t('master.toolkit.gen.npcCat.leader')}
                </option>
                <option value="civilian">
                  {t('master.toolkit.gen.npcCat.civilian')}
                </option>
              </select>
            </div>
            <button
              type="button"
              onClick={() =>
                setQuickNpcResult(generateQuickNpcProfile(quickNpcCat))
              }
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--pr-chip-gold-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('master.toolkit.gen.npcGenerateBtn')}</span>
            </button>

            {quickNpcResult && localizedNpc && (
              <div className="space-y-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                <div>
                  <div className="font-bold text-[var(--pr-accent-gold)]">
                    {quickNpcResult.fullName}
                  </div>
                  <div className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
                    {localizedNpc.role}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--pr-text-muted)]">
                    {localizedNpc.trait}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      handleResetNpcEditor();
                      setNpcName(quickNpcResult.fullName);
                      setNpcTitle(localizedNpc.role);
                      setNpcNotes(localizedNpc.trait);
                      openMasterSection('npc-editor');
                      showMasterToast(
                        t('master.toolkit.gen.npcOpenedToast', {
                          name: quickNpcResult.fullName,
                          role: localizedNpc.role,
                        }),
                      );
                    }}
                    className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    {t('master.toolkit.gen.npcUseInEditorBtn')}
                  </button>
                  <button
                    type="button"
                    disabled={isActionBusy('log-quick-npc')}
                    onClick={() => {
                      const summary = t('master.toolkit.gen.npcSummary', {
                        name: quickNpcResult.fullName,
                        role: localizedNpc.role,
                        trait: localizedNpc.trait,
                      });
                      void runBusyAction('log-quick-npc', async () => {
                        if (isLive) {
                          const ok = await appendRoomLog('info', summary);
                          if (!ok) {
                            showMasterToast(
                              getLiveError(t('master.toolkit.gen.logError')),
                              'error',
                            );
                            return;
                          }
                        } else {
                          appendCombatLog('info', summary);
                        }
                        showMasterToast(summary);
                      });
                    }}
                    className="pr-btn-compact rounded border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-chip-gold-bg)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25 disabled:opacity-50"
                  >
                    {t('master.toolkit.gen.sendToLogBtn')}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 2. Imprevisto di Viaggio */}
          <div className="space-y-2.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="quick-travel-env"
                className="font-bold text-[var(--pr-text)]"
              >
                {t('master.toolkit.gen.travelHeading')}
              </label>
              <select
                id="quick-travel-env"
                value={travelEnvFilter}
                onChange={(e) =>
                  setTravelEnvFilter(
                    e.target.value as SceneEnvironmentId | 'any',
                  )
                }
                className="min-h-6 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-[11px] text-[var(--pr-text)]"
              >
                <option value="any">
                  {t('master.toolkit.gen.travelEnvFromScene', {
                    env: getLocalizedSceneEnvironmentLabel(
                      activeSceneClock.environment,
                      lang,
                    ),
                  })}
                </option>
                <option value="open">
                  {t('master.toolkit.gen.travelEnvOpen')}
                </option>
                <option value="cave">
                  {t('master.toolkit.gen.travelEnvCave')}
                </option>
                <option value="water">
                  {t('master.toolkit.gen.travelEnvWater')}
                </option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => {
                const envToUse =
                  travelEnvFilter === 'any'
                    ? activeSceneClock.environment
                    : travelEnvFilter;
                setTravelResult(generateTravelComplication(envToUse));
              }}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--pr-chip-sky-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/25"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('master.toolkit.gen.travelGenerateBtn')}</span>
            </button>

            {travelResult && localizedTravel && (
              <div className="space-y-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                <div>
                  <div className="font-bold text-[var(--pr-accent-sky)]">
                    {localizedTravel.title}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--pr-text-muted)]">
                    {localizedTravel.description}
                  </p>
                  <p className="mt-1 text-[11px] font-semibold text-[var(--pr-accent-gold)]">
                    {t('master.toolkit.gen.travelCheckLine', {
                      check: localizedTravel.suggestedCheck,
                      difficulty: travelResult.difficulty,
                    })}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isActionBusy('log-quick-travel')}
                  onClick={() => {
                    const summary = t('master.toolkit.gen.travelSummary', {
                      title: localizedTravel.title,
                      description: localizedTravel.description,
                      check: localizedTravel.suggestedCheck,
                      difficulty: travelResult.difficulty,
                    });
                    void runBusyAction('log-quick-travel', async () => {
                      if (isLive) {
                        const ok = await appendRoomLog('info', summary);
                        if (!ok) {
                          showMasterToast(
                            getLiveError(t('master.toolkit.gen.logError')),
                            'error',
                          );
                          return;
                        }
                      } else {
                        appendCombatLog('info', summary);
                      }
                      showMasterToast(summary);
                    });
                  }}
                  className="pr-btn-compact rounded border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-chip-sky-bg)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/25 disabled:opacity-50"
                >
                  {t('master.toolkit.gen.sendToLogBtn')}
                </button>
              </div>
            )}
          </div>

          {/* 3. Bottino Rapido per Rango */}
          <div className="space-y-2.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="quick-loot-rank"
                className="font-bold text-[var(--pr-text)]"
              >
                {t('master.toolkit.gen.lootHeading')}
              </label>
              <select
                id="quick-loot-rank"
                value={lootRank}
                onChange={(e) => setLootRank(e.target.value as RankId)}
                className="min-h-6 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-[11px] text-[var(--pr-text)]"
              >
                {RANK_ORDER.map((r) => (
                  <option key={r} value={r}>
                    {getLocalizedRankLabel(r, lang)}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() =>
                setLootResult(generateQuickLootForRank(lootRank, data.items))
              }
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--pr-chip-emerald-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('master.toolkit.gen.lootGenerateBtn')}</span>
            </button>

            {lootResult && (
              <div className="space-y-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                <div className="font-bold text-[var(--pr-accent-emerald)]">
                  ₽{localizedLootMoney} + {lootResult.itemQty}×{' '}
                  {localizedLootItem}
                </div>
                <div className="text-[11px] text-[var(--pr-text-muted)]">
                  {t('master.toolkit.gen.lootRankLine', {
                    rank: localizedLootRank,
                  })}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={isActionBusy('group-reward')}
                    onClick={() =>
                      void handleExecuteGroupReward({
                        moneyDelta: lootResult.money,
                        itemId: lootResult.itemId,
                        itemQty: lootResult.itemQty,
                      })
                    }
                    className="pr-btn-compact rounded bg-[var(--pr-accent-emerald)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--pr-on-emerald)] hover:opacity-90 disabled:opacity-50"
                  >
                    {t('master.toolkit.gen.lootAssignGroupBtn')}
                  </button>
                  <button
                    type="button"
                    disabled={isActionBusy('log-quick-loot')}
                    onClick={() => {
                      const summary = t('master.toolkit.gen.lootSummary', {
                        rank: localizedLootRank,
                        money: localizedLootMoney,
                        qty: lootResult.itemQty,
                        item: localizedLootItem,
                      });
                      void runBusyAction('log-quick-loot', async () => {
                        if (isLive) {
                          const ok = await appendRoomLog('info', summary);
                          if (!ok) {
                            showMasterToast(
                              getLiveError(t('master.toolkit.gen.logError')),
                              'error',
                            );
                            return;
                          }
                        } else {
                          appendCombatLog('info', summary);
                        }
                        showMasterToast(summary);
                      });
                    }}
                    className="pr-btn-compact rounded border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25 disabled:opacity-50"
                  >
                    {t('master.toolkit.gen.lootLogOnlyBtn')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
      {/* Tiri Segreti del Master */}
      <section className="pr-card space-y-3 p-4">
        <h2 className="font-display flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
          <D6SuccessIcon
            size={16}
            className="text-[var(--pr-accent-violet)]"
          />
          <EyeOff
            className="h-4 w-4 text-[var(--pr-accent-violet)]"
            aria-hidden="true"
          />
          <span>{t('master.toolkit.secret.title')}</span>
        </h2>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={secretLabel}
            onChange={(e) => setSecretLabel(e.target.value)}
            placeholder={t('master.toolkit.secret.labelPlaceholder')}
            aria-label={t('master.toolkit.secret.labelAria')}
            className="pr-input min-w-0 flex-1 text-xs"
          />
          <input
            type="number"
            min={1}
            max={20}
            value={secretPool}
            onChange={(e) =>
              setSecretPool(
                Math.max(1, Math.min(20, Math.trunc(Number(e.target.value) || 1))),
              )
            }
            aria-label={t('master.toolkit.secret.poolAria')}
            className="pr-input font-mono-num !w-16 text-xs"
          />
          <button
            type="button"
            onClick={() => {
              const safePool = Math.max(
                1,
                Math.min(20, Math.trunc(secretPool) || 1),
              );
              const entry = createSecretMasterRoll(
                secretLabel.trim() || t('master.toolkit.secret.defaultLabel'),
                safePool,
              );
              setSecretRolls((prev) => [entry, ...prev.slice(0, 9)]);
              setSecretLabel('');
            }}
            className="inline-flex items-center gap-1.5 rounded-[var(--pr-radius-btn)] border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-violet-text)] transition-colors hover:bg-[var(--pr-accent-violet)]/25"
          >
            <D6SuccessIcon size={13} />
            <span>{t('master.toolkit.secret.rollBtn')}</span>
          </button>
        </div>

        {secretRolls.length > 0 && (
          <ul className="max-h-44 space-y-1.5 overflow-y-auto">
            {secretRolls.map((r) => {
              const displayLabel =
                lang === 'en' && r.label === 'Tiro Segreto Master'
                  ? t('master.toolkit.secret.defaultLabel')
                  : r.label;
              const diceList = r.dice.join(', ');
              return (
                <li
                  key={r.id}
                  className="pr-panel-inset flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-[var(--pr-text)]">
                      {displayLabel}
                    </span>{' '}
                    <span className="font-mono-num font-semibold text-[var(--pr-accent-violet)]">
                      {t('master.toolkit.secret.rollResult', {
                        pool: r.dicePool,
                        successes: r.successes,
                        dice: diceList,
                      })}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={r.revealed || isActionBusy(`secret-reveal:${r.id}`)}
                    onClick={() => {
                      const msg = t('master.toolkit.secret.revealLog', {
                        label: displayLabel,
                        pool: r.dicePool,
                        successes: r.successes,
                        dice: diceList,
                      });
                      void runBusyAction(`secret-reveal:${r.id}`, async () => {
                        if (isLive) {
                          const ok = await appendRoomLog('info', msg);
                          if (!ok) {
                            showMasterToast(
                              getLiveError(
                                t('master.toolkit.secret.revealError'),
                              ),
                              'error',
                            );
                            return;
                          }
                        } else {
                          appendCombatLog('info', msg);
                        }
                        setSecretRolls((prev) =>
                          prev.map((x) =>
                            x.id === r.id ? { ...x, revealed: true } : x,
                          ),
                        );
                      });
                    }}
                    className={`pr-btn-compact rounded-[var(--pr-radius-btn)] border px-2.5 py-1 text-[11px] font-bold transition-colors disabled:opacity-60 ${
                      r.revealed
                        ? 'border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                        : 'border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/25'
                    }`}
                  >
                    {t(
                      r.revealed
                        ? 'master.toolkit.secret.revealedBtn'
                        : 'master.toolkit.secret.revealBtn',
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

export const MemoToolkitGeneratorsPanel = memo(ToolkitGeneratorsPanel);
