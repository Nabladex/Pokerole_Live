import { type QuickNpcCategory, RANK_CONFIGS, RANK_ORDER, SCENE_ENVIRONMENT_LABELS_IT, createSecretMasterRoll, generateQuickLootForRank, generateQuickNpcProfile, generateTravelComplication } from '../../engine';
import type { RankId, SceneEnvironmentId } from '../../types';
import { D6SuccessIcon } from '../icons';
import { EyeOff, RefreshCw } from 'lucide-react';
import type { MasterTabCtx } from './useMasterTabController';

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
  return (
    <>
      {/* Blocco 4 (alpha-1.1.S): Toolkit Rapido del Master — 3 Micro-Generatori al Volo */}
      <section
        aria-label="Toolkit Rapido del Master: Generatori al Volo"
        className="pr-card space-y-3 p-4 sm:p-5"
      >
        <div>
          <h2 className="font-display flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
            <D6SuccessIcon
              size={16}
              className="text-[var(--pr-accent-gold)]"
            />
            <span>Toolkit Rapido del Master — Generatori al Volo</span>
          </h2>
          <p className="text-xs text-[var(--pr-text-muted)]">
            Improvvisa in 1 clic PNG con tratto narrativo, imprevisti di viaggio
            calibrati sull&apos;ambiente e bottini bilanciati per Rango.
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
                1. Nome &amp; Spunto PNG
              </label>
              <select
                id="quick-npc-cat"
                value={quickNpcCat}
                onChange={(e) =>
                  setQuickNpcCat(e.target.value as QuickNpcCategory)
                }
                className="min-h-6 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-[11px] text-[var(--pr-text)]"
              >
                <option value="any">Qualsiasi Ruolo</option>
                <option value="trainer">Allenatore / Rivale</option>
                <option value="leader">Capopalestra / Boss</option>
                <option value="civilian">Civile / Esperto</option>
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
              <span>Genera Nome PNG</span>
            </button>

            {quickNpcResult && (
              <div className="space-y-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                <div>
                  <div className="font-bold text-[var(--pr-accent-gold)]">
                    {quickNpcResult.fullName}
                  </div>
                  <div className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
                    {quickNpcResult.roleIt}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--pr-text-muted)]">
                    {quickNpcResult.traitIt}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      handleResetNpcEditor();
                      setNpcName(quickNpcResult.fullName);
                      setNpcTitle(quickNpcResult.roleIt);
                      setNpcNotes(quickNpcResult.traitIt);
                      openMasterSection('npc-editor');
                      showMasterToast(
                        `👤 Modulo PNG aperto: ${quickNpcResult.fullName} (${quickNpcResult.roleIt}).`,
                      );
                    }}
                    className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    Usa in Nuovo PNG
                  </button>
                  <button
                    type="button"
                    disabled={isActionBusy('log-quick-npc')}
                    onClick={() => {
                      void runBusyAction('log-quick-npc', async () => {
                        if (isLive) {
                          const ok = await appendRoomLog(
                            'info',
                            quickNpcResult.summaryIt,
                          );
                          if (!ok) {
                            showMasterToast(
                              getLiveError('Impossibile inviare il log alla stanza.'),
                              'error',
                            );
                            return;
                          }
                        } else {
                          appendCombatLog('info', quickNpcResult.summaryIt);
                        }
                        showMasterToast(quickNpcResult.summaryIt);
                      });
                    }}
                    className="pr-btn-compact rounded border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-chip-gold-bg)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25 disabled:opacity-50"
                  >
                    Invia al Log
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
                2. Imprevisto di Viaggio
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
                  Da Scena ({SCENE_ENVIRONMENT_LABELS_IT[activeSceneClock.environment]}) / Tutti
                </option>
                <option value="open">Aperto / Sentiero</option>
                <option value="cave">Caverna / Montagna</option>
                <option value="water">Acqua / Costa</option>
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
              <span>Genera Imprevisto</span>
            </button>

            {travelResult && (
              <div className="space-y-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                <div>
                  <div className="font-bold text-[var(--pr-accent-sky)]">
                    {travelResult.titleIt}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--pr-text-muted)]">
                    {travelResult.descriptionIt}
                  </p>
                  <p className="mt-1 text-[11px] font-semibold text-[var(--pr-accent-gold)]">
                    Prova: {travelResult.suggestedCheckIt} (Diff.{' '}
                    {travelResult.difficulty})
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isActionBusy('log-quick-travel')}
                  onClick={() => {
                    void runBusyAction('log-quick-travel', async () => {
                      if (isLive) {
                        const ok = await appendRoomLog(
                          'info',
                          travelResult.summaryIt,
                        );
                        if (!ok) {
                          showMasterToast(
                            getLiveError('Impossibile inviare il log alla stanza.'),
                            'error',
                          );
                          return;
                        }
                      } else {
                        appendCombatLog('info', travelResult.summaryIt);
                      }
                      showMasterToast(travelResult.summaryIt);
                    });
                  }}
                  className="pr-btn-compact rounded border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-chip-sky-bg)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/25 disabled:opacity-50"
                >
                  Invia al Log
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
                3. Bottino Rapido per Rango
              </label>
              <select
                id="quick-loot-rank"
                value={lootRank}
                onChange={(e) => setLootRank(e.target.value as RankId)}
                className="min-h-6 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-[11px] text-[var(--pr-text)]"
              >
                {RANK_ORDER.map((r) => (
                  <option key={r} value={r}>
                    {(RANK_CONFIGS[r] ?? RANK_CONFIGS.starter).nameIt}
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
              <span>Genera Bottino</span>
            </button>

            {lootResult && (
              <div className="space-y-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                <div className="font-bold text-[var(--pr-accent-emerald)]">
                  ₽{lootResult.money.toLocaleString('it-IT')} +{' '}
                  {lootResult.itemQty}× {lootResult.itemNameIt}
                </div>
                <div className="text-[11px] text-[var(--pr-text-muted)]">
                  Fascia Rango: {lootResult.rankNameIt}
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
                    Assegna subito al Gruppo
                  </button>
                  <button
                    type="button"
                    disabled={isActionBusy('log-quick-loot')}
                    onClick={() => {
                      void runBusyAction('log-quick-loot', async () => {
                        if (isLive) {
                          const ok = await appendRoomLog(
                            'info',
                            lootResult.summaryIt,
                          );
                          if (!ok) {
                            showMasterToast(
                              getLiveError('Impossibile inviare il log alla stanza.'),
                              'error',
                            );
                            return;
                          }
                        } else {
                          appendCombatLog('info', lootResult.summaryIt);
                        }
                        showMasterToast(lootResult.summaryIt);
                      });
                    }}
                    className="pr-btn-compact rounded border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25 disabled:opacity-50"
                  >
                    Solo nel Log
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
            <span>Tiri Segreti del Master (Privati finché non rivelati)</span>
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={secretLabel}
              onChange={(e) => setSecretLabel(e.target.value)}
              placeholder="Es. Percezione PNG / Trappola..."
              aria-label="Etichetta tiro segreto"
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
              aria-label="Numero dadi tiro segreto"
              className="pr-input font-mono-num !w-16 text-xs"
            />
            <button
              type="button"
              onClick={() => {
                const safePool = Math.max(
                  1,
                  Math.min(20, Math.trunc(secretPool) || 1),
                );
                const entry = createSecretMasterRoll(secretLabel, safePool);
                setSecretRolls((prev) => [entry, ...prev.slice(0, 9)]);
                setSecretLabel('');
              }}
              className="inline-flex items-center gap-1.5 rounded-[var(--pr-radius-btn)] border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-violet-text)] transition-colors hover:bg-[var(--pr-accent-violet)]/25"
            >
              <D6SuccessIcon size={13} />
              <span>Tira Segreto</span>
            </button>
          </div>

          {secretRolls.length > 0 && (
            <ul className="max-h-44 space-y-1.5 overflow-y-auto">
              {secretRolls.map((r) => (
                <li
                  key={r.id}
                  className="pr-panel-inset flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-[var(--pr-text)]">
                      {r.label}
                    </span>{' '}
                    <span className="font-mono-num font-semibold text-[var(--pr-accent-violet)]">
                      ({r.dicePool}d6 → {r.successes} succ. [{r.dice.join(', ')}])
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={r.revealed || isActionBusy(`secret-reveal:${r.id}`)}
                    onClick={() => {
                      const msg = `🎲 [Tiro Master Rivelato] ${r.label}: ${r.dicePool}d6 → ${r.successes} successi [${r.dice.join(', ')}]`;
                      void runBusyAction(`secret-reveal:${r.id}`, async () => {
                        if (isLive) {
                          const ok = await appendRoomLog('info', msg);
                          if (!ok) {
                            showMasterToast(
                              getLiveError(
                                'Impossibile rivelare il tiro nella stanza.',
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
                    {r.revealed ? 'Rivelato ✓' : 'Rivela ai Giocatori'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
    </>
  );
}
