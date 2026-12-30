import { memo } from 'react';
import { calculateDerivedStats } from '../../engine';
import type { NpcTrainer } from '../../types';
import { RankBadge } from '../RankBadge';
import { HpHeartIcon, PokeballIcon, RankIcon } from '../icons';
import { hpFillColor } from './helpers';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { MasterTabCtx } from './useMasterTabController';

export type NpcRosterPanelProps = Pick<
  MasterTabCtx,
  | 'activeDefenseMode'
  | 'activeNpcRoster'
  | 'data'
  | 'deployMultiFormationToArena'
  | 'editingNpcId'
  | 'getLiveError'
  | 'handleResetNpcEditor'
  | 'handleStartEditNpc'
  | 'isActionBusy'
  | 'isLive'
  | 'preview'
  | 'removeNpcTrainer'
  | 'removeRoomNpcTrainer'
  | 'runBusyAction'
  | 'saveNpcTrainer'
  | 'saveRoomNpcTrainer'
  | 'sendWildToArenaCore'
  | 'setNpcSubTab'
  | 'showMasterToast'
>;

export function NpcRosterPanel({
  activeDefenseMode,
  activeNpcRoster,
  data,
  deployMultiFormationToArena,
  editingNpcId,
  getLiveError,
  handleResetNpcEditor,
  handleStartEditNpc,
  isActionBusy,
  isLive,
  preview,
  removeNpcTrainer,
  removeRoomNpcTrainer,
  runBusyAction,
  saveNpcTrainer,
  saveRoomNpcTrainer,
  sendWildToArenaCore,
  setNpcSubTab,
  showMasterToast,
}: NpcRosterPanelProps) {
  return (
    <section className="pr-card space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
                    <RankIcon
                      rank="ace"
                      size={16}
                      className="text-[var(--pr-accent-gold)]"
                    />
                    <span>
                      Roster Allenatori PNG / Capipalestra ({activeNpcRoster.length})
                    </span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      handleResetNpcEditor();
                      setNpcSubTab('editor');
                    }}
                    className="pr-btn-secondary px-3 py-1.5 text-xs"
                  >
                    <Plus
                      className="h-3.5 w-3.5 text-[var(--pr-accent-gold)]"
                      aria-hidden="true"
                    />
                    <span>Nuovo PNG</span>
                  </button>
                </div>

                {activeNpcRoster.length === 0 ? (
                  <div className="pr-panel-inset flex flex-col items-start gap-3 p-4 text-xs text-[var(--pr-text-muted)]">
                    <p>
                      Nessun PNG salvato. Usa &quot;Crea / Modifica PNG&quot; per
                      preparare Capipalestra, Rivali o Allenatori con squadre fino
                      a 6 Pokémon.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        handleResetNpcEditor();
                        setNpcSubTab('editor');
                      }}
                      className="pr-btn-secondary inline-flex min-h-9 items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
                    >
                      <Plus
                        className="h-3.5 w-3.5 text-[var(--pr-accent-gold)]"
                        aria-hidden="true"
                      />
                      <span>Crea / Modifica PNG</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {activeNpcRoster.map((npc) => (
                      <div
                        key={npc.id}
                        className="pr-panel-inset space-y-2.5 p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {npc.avatarUrl ? (
                              <img
                                src={npc.avatarUrl}
                                alt={npc.name}
                                referrerPolicy="no-referrer"
                                className="h-8 w-8 shrink-0 rounded-full border-2 border-[#D99B26] object-cover"
                              />
                            ) : (
                              <RankIcon
                                rank={npc.rank}
                                size={15}
                                className="shrink-0 text-[var(--pr-accent-gold)]"
                              />
                            )}
                            <span className="font-display text-sm font-bold text-[var(--pr-text)]">
                              {npc.title} {npc.name}
                            </span>
                            <RankBadge rank={npc.rank} />
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleStartEditNpc(npc)}
                              className="pr-btn-secondary px-2 py-0.5 text-[10px]"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                              <span>Modifica</span>
                            </button>
                            {(npc.team ?? []).length < 6 && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleStartEditNpc(npc, { focusAdder: true })
                                }
                                className="pr-target-min inline-flex items-center gap-1 rounded-[var(--pr-radius-btn)] border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25"
                              >
                                <PokeballIcon size={11} />
                                <span>+ Pokémon</span>
                              </button>
                            )}
                            {(npc.team ?? []).length < 6 && preview && (
                              <button
                                type="button"
                                disabled={isActionBusy(`npc-add:${npc.id}`)}
                                onClick={() => {
                                  void runBusyAction(
                                    `npc-add:${npc.id}`,
                                    async () => {
                                      const updated: NpcTrainer = {
                                        ...npc,
                                        team: [
                                          ...(npc.team ?? []),
                                          {
                                            ...preview,
                                            instanceId: `npc-pkmn-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                                            nickname: `${preview.nickname} (${npc.name})`,
                                            specialWildTag: 'uncatchable',
                                          },
                                        ],
                                      };
                                      if (isLive) {
                                        const ok =
                                          await saveRoomNpcTrainer(updated);
                                        if (!ok) {
                                          showMasterToast(
                                            getLiveError(
                                              `Impossibile aggiornare la squadra di ${npc.name}.`,
                                            ),
                                            'error',
                                          );
                                          return;
                                        }
                                      } else {
                                        saveNpcTrainer(updated);
                                      }
                                      showMasterToast(
                                        `+1 Pokémon (${preview.nickname}) aggiunto alla squadra di ${npc.name}.`,
                                      );
                                    },
                                  );
                                }}
                                className="pr-target-min inline-flex items-center gap-1 rounded-[var(--pr-radius-btn)] border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/25 disabled:opacity-50"
                              >
                                <PokeballIcon size={11} />
                                <span>
                                  + Anteprima ({(npc.team ?? []).length}/6)
                                </span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isActionBusy(`npc-deploy-1v1:${npc.id}`)}
                              onClick={() => {
                                void runBusyAction(
                                  `npc-deploy-1v1:${npc.id}`,
                                  async () => {
                                    const npcTeam = npc.team ?? [];
                                    if (npcTeam.length === 0) {
                                      showMasterToast(
                                        `Impossibile schierare ${npc.name}: la squadra PNG è vuota.`,
                                        'error',
                                      );
                                      return;
                                    }
                                    const lead =
                                      npcTeam.find((p) => p.currentHp > 0) ??
                                      null;
                                    if (!lead) {
                                      showMasterToast(
                                        `Impossibile schierare ${npc.name}: nessun Pokémon con PS > 0 schierabile.`,
                                        'error',
                                      );
                                      return;
                                    }
                                    const sent = await sendWildToArenaCore(
                                      lead,
                                      npc.id,
                                      npcTeam,
                                    );
                                    if (!sent) return;
                                    showMasterToast(
                                      `⚔️ Squadra di ${npc.name} (${npcTeam.length}) caricata in Arena!`,
                                    );
                                  },
                                );
                              }}
                              className="pr-btn-primary px-2 py-0.5 text-[10px] disabled:opacity-50"
                            >
                              <PokeballIcon size={11} />
                              <span>Schiera in Arena (1v1)</span>
                            </button>
                            {(npc.team ?? []).filter((p) => p.currentHp > 0)
                              .length >= 2 && (
                              <button
                                type="button"
                                disabled={isActionBusy(
                                  `npc-deploy-2v2:${npc.id}`,
                                )}
                                onClick={() => {
                                  const npcTeam = npc.team ?? [];
                                  const pair = npcTeam
                                    .filter((p) => p.currentHp > 0)
                                    .slice(0, 2);
                                  void runBusyAction(
                                    `npc-deploy-2v2:${npc.id}`,
                                    async () => {
                                      await deployMultiFormationToArena({
                                        foePokemons: pair,
                                        battleFormat: '2v2',
                                        npcTrainerId: npc.id,
                                        npcTrainerName: npc.name,
                                        wildBatchToSave: npcTeam,
                                      });
                                    },
                                  );
                                }}
                                className="pr-target-min inline-flex items-center gap-1 rounded-[var(--pr-radius-btn)] border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25 disabled:opacity-50"
                              >
                                <PokeballIcon size={11} />
                                <span>Schiera Coppia (2v2)</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isActionBusy(`npc-del:${npc.id}`)}
                              aria-label={`Elimina PNG ${npc.name}`}
                              onClick={() => {
                                void runBusyAction(
                                  `npc-del:${npc.id}`,
                                  async () => {
                                    if (isLive) {
                                      const ok =
                                        await removeRoomNpcTrainer(npc.id);
                                      if (!ok) {
                                        showMasterToast(
                                          getLiveError(
                                            `Impossibile eliminare il PNG ${npc.name}.`,
                                          ),
                                          'error',
                                        );
                                        return;
                                      }
                                    } else {
                                      removeNpcTrainer(npc.id);
                                    }
                                    if (editingNpcId === npc.id) {
                                      handleResetNpcEditor();
                                    }
                                  },
                                );
                              }}
                              className="pr-btn-compact rounded border border-[var(--pr-accent-crimson)]/40 p-1 text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/15 disabled:opacity-50"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                        {npc.notes?.trim() && (
                          <p className="text-[11px] italic text-[var(--pr-text-muted)]">
                            {npc.notes.trim()}
                          </p>
                        )}
                        {(npc.team ?? []).length === 0 ? (
                          <p className="text-[11px] text-[var(--pr-text-muted)]">
                            PNG narrativo — nessun Pokémon in squadra.
                          </p>
                        ) : (
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {(npc.team ?? []).map((p) => {
                            const sp = data.speciesMap[p.speciesId];
                            const maxHp = sp
                              ? calculateDerivedStats(p, sp, activeDefenseMode)
                                  .maxHp
                              : Math.max(p.currentHp, 1);
                            const hpPct =
                              maxHp > 0
                                ? Math.max(
                                    0,
                                    Math.min(100, (p.currentHp / maxHp) * 100),
                                  )
                                : 0;
                            return (
                              <div
                                key={p.instanceId}
                                className="space-y-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-[11px]"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-[var(--pr-text)]">
                                    <PokeballIcon
                                      size={12}
                                      className="shrink-0 text-[var(--pr-accent-crimson-text)]"
                                    />
                                    <span className="truncate">{p.nickname}</span>
                                  </span>
                                  <span className="font-mono-num inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold text-[var(--pr-text-muted)]">
                                    <HpHeartIcon
                                      size={10}
                                      className="text-[var(--pr-accent-crimson-text)]"
                                    />
                                    <span>
                                      {p.currentHp}/{maxHp}
                                    </span>
                                  </span>
                                </div>
                                <div className="pr-hp-track !h-1.5">
                                  <div
                                    className="pr-hp-fill"
                                    style={{
                                      width: `${hpPct}%`,
                                      backgroundColor: hpFillColor(hpPct),
                                    }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
    </section>
  );
}

export const MemoNpcRosterPanel = memo(NpcRosterPanel);
