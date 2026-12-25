import { useRef, useState } from 'react';
import { RANK_CONFIGS, RANK_ORDER } from '../../engine';
import { useRoomStore } from '../../store/useRoomStore';
import type { RankId } from '../../types';
import {
  MAX_ROOM_IMAGES_BYTES,
  compressAvatarImageFile,
  estimateDataUrlBytes,
  estimateRoomImagesBytes,
  formatRoomImageBudgetError,
} from '../../utils/mapImage';
import { RankBadge } from '../RankBadge';
import { Crown, Plus, Save, Trash2, Upload, UserRound } from 'lucide-react';
import type { MasterTabCtx } from './useMasterTabController';

export type NpcEditorPanelProps = Pick<
  MasterTabCtx,
  | 'editingNpcId'
  | 'handleResetNpcEditor'
  | 'handleSaveNpcEditor'
  | 'isActionBusy'
  | 'npcAvatarUrl'
  | 'npcDraftTeam'
  | 'npcName'
  | 'npcRank'
  | 'npcSubTab'
  | 'npcTitle'
  | 'preview'
  | 'setNpcAvatarUrl'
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
  npcAvatarUrl,
  npcDraftTeam,
  npcName,
  npcRank,
  npcSubTab,
  npcTitle,
  preview,
  setNpcAvatarUrl,
  setNpcDraftTeam,
  setNpcName,
  setNpcRank,
  setNpcTitle,
  tabIdPrefix,
}: NpcEditorPanelProps) {
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const roomCode = useRoomStore((s) => s.roomCode);
  const roomStatus = useRoomStore((s) => s.status);
  const roomRole = useRoomStore((s) => s.role);
  const hasRoomDoc = useRoomStore((s) => Boolean(s.roomDoc));
  const isRoomLive = Boolean(
    roomCode &&
      hasRoomDoc &&
      roomRole === 'master' &&
      (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );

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
                      className="pr-btn-compact rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                    >
                      Annulla modifica (Nuovo PNG)
                    </button>
                  )}
                </div>

                {/* Foto / Token PNG */}
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-2.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#D99B26] bg-[var(--pr-surface)]">
                    {npcAvatarUrl ? (
                      <img
                        src={npcAvatarUrl}
                        alt={npcName || 'PNG'}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <UserRound className="h-6 w-6 text-[var(--pr-text-muted)]" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs font-bold text-[var(--pr-text)]">
                      Foto / Token PNG
                    </p>
                    <p className="text-[11px] text-[var(--pr-text-muted)]">
                      Usata automaticamente nel Roster PNG e sui token collegati in Mappa (~10 KB WebP).
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        ref={avatarInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          setAvatarBusy(true);
                          setAvatarError(null);
                          try {
                            const res = await compressAvatarImageFile(file);
                            const currentRoomDoc = isRoomLive
                              ? useRoomStore.getState().roomDoc
                              : null;
                            if (currentRoomDoc) {
                              const usedBytes = estimateRoomImagesBytes(currentRoomDoc);
                              const existingNpc = editingNpcId
                                ? (currentRoomDoc.npcRoster ?? []).find(
                                    (n) => n.id === editingNpcId,
                                  )
                                : undefined;
                              const prevAvatarBytes = estimateDataUrlBytes(
                                existingNpc?.avatarUrl ?? '',
                              );
                              const projectedBytes =
                                Math.max(0, usedBytes - prevAvatarBytes) +
                                res.byteSize;
                              if (projectedBytes > MAX_ROOM_IMAGES_BYTES) {
                                setAvatarError(
                                  formatRoomImageBudgetError(projectedBytes),
                                );
                                return;
                              }
                            }
                            setNpcAvatarUrl(res.dataUrl);
                          } catch (err) {
                            setAvatarError(
                              err instanceof Error
                                ? err.message
                                : 'Impossibile caricare la foto PNG.',
                            );
                          } finally {
                            setAvatarBusy(false);
                          }
                        }}
                      />
                      <button
                        type="button"
                        disabled={avatarBusy}
                        onClick={() => avatarInputRef.current?.click()}
                        className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[#267D73] px-2.5 text-[11px] font-bold text-white hover:opacity-95 disabled:opacity-50"
                      >
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{avatarBusy ? 'Compressione...' : 'Carica Foto'}</span>
                      </button>
                      {npcAvatarUrl && (
                        <button
                          type="button"
                          onClick={() => setNpcAvatarUrl('')}
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/10 px-2 text-[11px] font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/20"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          <span>Rimuovi</span>
                        </button>
                      )}
                    </div>
                    {avatarError && (
                      <p className="text-[11px] font-semibold text-[var(--pr-accent-crimson-text)]">
                        {avatarError}
                      </p>
                    )}
                  </div>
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
                      className="pr-target-min inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-xs font-bold text-[var(--pr-accent-sky)] hover:bg-sky-500/25 disabled:opacity-40"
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
                            className="pr-btn-compact rounded border border-red-500/30 p-1 text-[var(--pr-accent-crimson-text)] hover:bg-red-500/15"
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
