import { RANK_CONFIGS, RANK_ORDER } from '../../engine';
import type { RankId } from '../../types';
import { RankBadge } from '../RankBadge';
import { Crown, Plus, Save, Trash2 } from 'lucide-react';
import type { MasterTabCtx } from './useMasterTabController';

export type NpcEditorPanelProps = Pick<
  MasterTabCtx,
  | 'editingNpcId'
  | 'handleResetNpcEditor'
  | 'handleSaveNpcEditor'
  | 'isActionBusy'
  | 'npcDraftTeam'
  | 'npcName'
  | 'npcRank'
  | 'npcSubTab'
  | 'npcTitle'
  | 'preview'
  | 'setNpcDraftTeam'
  | 'setNpcName'
  | 'setNpcRank'
  | 'setNpcTitle'
  | 'tabIdPrefix'
>;

export function NpcEditorPanel({
  editingNpcId,
  handleResetNpcEditor,
  handleSaveNpcEditor,
  isActionBusy,
  npcDraftTeam,
  npcName,
  npcRank,
  npcSubTab,
  npcTitle,
  preview,
  setNpcDraftTeam,
  setNpcName,
  setNpcRank,
  setNpcTitle,
  tabIdPrefix,
}: NpcEditorPanelProps) {
  return (
    <>
            {npcSubTab === 'editor' && (
              <section
                role="tabpanel"
                id={`${tabIdPrefix}-npc-panel-editor`}
                aria-labelledby={`${tabIdPrefix}-npc-tab-editor`}
                className="space-y-4 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
                    <Crown className="h-4 w-4 text-[var(--pr-accent-gold)]" aria-hidden="true" />
                    {editingNpcId
                      ? 'Modifica Allenatore PNG'
                      : 'Crea Nuovo Allenatore PNG / Capipalestra'}
                  </h2>
                  {editingNpcId && (
                    <button
                      type="button"
                      onClick={handleResetNpcEditor}
                      className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                    >
                      Annulla modifica (Nuovo PNG)
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <input
                    type="text"
                    value={npcName}
                    onChange={(e) => setNpcName(e.target.value)}
                    placeholder="Nome PNG (es. Brock)"
                    aria-label="Nome PNG"
                    className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-2 text-xs text-[var(--pr-text)]"
                  />
                  <input
                    type="text"
                    value={npcTitle}
                    onChange={(e) => setNpcTitle(e.target.value)}
                    placeholder="Titolo (es. Capopalestra)"
                    aria-label="Titolo PNG"
                    className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-2 text-xs text-[var(--pr-text)]"
                  />
                  <select
                    aria-label="Rango PNG"
                    value={npcRank}
                    onChange={(e) => setNpcRank(e.target.value as RankId)}
                    className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-2 text-xs text-[var(--pr-text)]"
                  >
                    {RANK_ORDER.map((r) => (
                      <option key={r} value={r}>
                        {(RANK_CONFIGS[r] ?? RANK_CONFIGS.starter).nameIt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--pr-text)]">
                      Squadra PNG ({npcDraftTeam.length}/6)
                    </span>
                    <button
                      type="button"
                      disabled={npcDraftTeam.length >= 6 || !preview}
                      onClick={() => {
                        if (!preview) return;
                        const label = npcName.trim() || 'PNG';
                        setNpcDraftTeam((prev) => [
                          ...prev,
                          {
                            ...preview,
                            instanceId: `npc-pkmn-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                            nickname: `${preview.nickname} (${label})`,
                            specialWildTag: 'uncatchable',
                          },
                        ]);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-xs font-bold text-[var(--pr-accent-sky)] hover:bg-sky-500/25 disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        Aggiungi Anteprima Corrente (
                        {preview?.nickname ?? 'nessuna'})
                      </span>
                    </button>
                  </div>

                  {npcDraftTeam.length === 0 ? (
                    <p className="text-[11px] text-[var(--pr-text-muted)]">
                      {preview
                        ? `Se salvi con squadra vuota, verrà incluso automaticamente il Pokémon in Anteprima (${preview.nickname}). Puoi generare altri Pokémon dalla tendina "Pokémon Selvatici & Habitat" e aggiungerli qui.`
                        : 'Genera almeno un Pokémon dalla tendina "Pokémon Selvatici & Habitat" e aggiungilo qui prima di salvare il PNG.'}
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {npcDraftTeam.map((p, idx) => (
                        <li
                          key={p.instanceId}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono-num text-[var(--pr-text-subtle)]">
                              #{idx + 1}
                            </span>
                            <span className="font-semibold text-[var(--pr-text)]">
                              {p.nickname}
                            </span>
                            <RankBadge rank={p.rank} />
                            <span className="font-mono-num text-[var(--pr-text-muted)]">
                              {p.currentHp} PS
                            </span>
                          </div>
                          <button
                            type="button"
                            aria-label={`Rimuovi ${p.nickname} dalla squadra PNG`}
                            onClick={() =>
                              setNpcDraftTeam((prev) =>
                                prev.filter((x) => x.instanceId !== p.instanceId),
                              )
                            }
                            className="rounded border border-red-500/30 p-1 text-[var(--pr-accent-crimson)] hover:bg-red-500/15"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isActionBusy('npc-save')}
                    onClick={() => void handleSaveNpcEditor()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {editingNpcId ? 'Salva Modifiche PNG' : 'Crea PNG nel Roster'}
                    </span>
                  </button>
                </div>
              </section>
            )}
    </>
  );
}
