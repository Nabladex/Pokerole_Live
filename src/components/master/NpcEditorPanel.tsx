import { memo, useEffect, useRef, useState } from 'react';
import { RANK_CONFIGS, RANK_ORDER } from '../../engine';
import { MAX_NPC_NOTES_LENGTH } from '../../services/roomHelpers/normalize';
import { useRoomStore } from '../../store/useRoomStore';
import type { RankId, WildArchetype } from '../../types';
import {
  MAX_ROOM_IMAGES_BYTES,
  compressAvatarImageFile,
  estimateDataUrlBytes,
  estimateRoomImagesBytes,
  formatRoomImageBudgetError,
} from '../../utils/mapImage';
import { RankBadge } from '../RankBadge';
import { SpeciesPicker } from '../SpeciesPicker';
import { FileUploadButton } from '../ui/FileUploadButton';
import { StatusMessage } from '../ui/StatusMessage';
import { ARCHETYPE_OPTIONS } from './constants';
import {
  ChevronDown,
  Crown,
  Plus,
  Save,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react';
import type { MasterTabCtx } from './useMasterTabController';

export type NpcEditorPanelProps = Pick<
  MasterTabCtx,
  | 'data'
  | 'editingNpcId'
  | 'handleAddNpcInlinePokemon'
  | 'handleResetNpcEditor'
  | 'handleSaveNpcEditor'
  | 'isActionBusy'
  | 'npcAvatarUrl'
  | 'npcDraftTeam'
  | 'npcInlineAdderFocusNonce'
  | 'npcName'
  | 'npcNotes'
  | 'npcRank'
  | 'npcTitle'
  | 'preview'
  | 'setNpcAvatarUrl'
  | 'setNpcDraftTeam'
  | 'setNpcName'
  | 'setNpcNotes'
  | 'setNpcRank'
  | 'setNpcTitle'
>;

export const NpcEditorPanel = memo(function NpcEditorPanel({
  data,
  editingNpcId,
  handleAddNpcInlinePokemon,
  handleResetNpcEditor,
  handleSaveNpcEditor,
  isActionBusy,
  npcAvatarUrl,
  npcDraftTeam,
  npcInlineAdderFocusNonce,
  npcName,
  npcNotes,
  npcRank,
  npcTitle,
  preview,
  setNpcAvatarUrl,
  setNpcDraftTeam,
  setNpcName,
  setNpcNotes,
  setNpcRank,
  setNpcTitle,
}: NpcEditorPanelProps) {
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [inlineAdderOpen, setInlineAdderOpen] = useState(true);
  const [lastFocusNonce, setLastFocusNonce] = useState(npcInlineAdderFocusNonce);
  if (npcInlineAdderFocusNonce !== lastFocusNonce) {
    setLastFocusNonce(npcInlineAdderFocusNonce);
    if (npcInlineAdderFocusNonce > 0) {
      setInlineAdderOpen(true);
    }
  }
  const [inlineSpeciesId, setInlineSpeciesId] = useState<string>(
    () => data.speciesMap?.pidgey?.id ?? data.pokedex?.[0]?.id ?? '',
  );
  const [inlineRankOverride, setInlineRankOverride] = useState<RankId | null>(
    null,
  );
  const [inlineArchetype, setInlineArchetype] =
    useState<WildArchetype>('balanced');
  const [inlineNickname, setInlineNickname] = useState('');
  const inlineAdderRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (npcInlineAdderFocusNonce <= 0) return;
    const rafId = window.requestAnimationFrame(() => {
      const searchInput = document.getElementById('npc-inline-species-search');
      if (searchInput instanceof HTMLElement) {
        searchInput.focus();
      }
      inlineAdderRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [npcInlineAdderFocusNonce]);

  const effectiveInlineSpeciesId =
    inlineSpeciesId && data.speciesMap[inlineSpeciesId]
      ? inlineSpeciesId
      : (data.pokedex[0]?.id ?? '');
  const effectiveInlineRank: RankId = inlineRankOverride ?? npcRank;
  const isTeamFull = npcDraftTeam.length >= 6;
  const isAddingInline = isActionBusy('npc-inline-add');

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

  const handleInlineAddClick = async () => {
    if (isTeamFull || !effectiveInlineSpeciesId) return;
    const ok = await handleAddNpcInlinePokemon({
      speciesId: effectiveInlineSpeciesId,
      rank: effectiveInlineRank,
      archetype: inlineArchetype,
      nickname: inlineNickname,
    });
    if (ok) {
      setInlineNickname('');
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-4">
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
                      onClick={() => {
                        setInlineRankOverride(null);
                        setInlineNickname('');
                        handleResetNpcEditor();
                      }}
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
                      <FileUploadButton
                        accept="image/*"
                        disabled={avatarBusy}
                        onFileSelect={async (file) => {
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
                        className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[#267D73] px-2.5 text-[11px] font-bold text-white hover:opacity-95 disabled:opacity-50"
                      >
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{avatarBusy ? 'Compressione...' : 'Carica Foto'}</span>
                      </FileUploadButton>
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
                    <StatusMessage
                      variant="error"
                      className="text-[11px] font-semibold text-[var(--pr-accent-crimson-text)]"
                    >
                      {avatarError}
                    </StatusMessage>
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
                    onChange={(e) => {
                      setNpcRank(e.target.value as RankId);
                      setInlineRankOverride(null);
                    }}
                    className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-2 text-xs text-[var(--pr-text)]"
                  >
                    {RANK_ORDER.map((r) => (
                      <option key={r} value={r}>
                        {(RANK_CONFIGS[r] ?? RANK_CONFIGS.starter).nameIt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <textarea
                    value={npcNotes}
                    onChange={(e) =>
                      setNpcNotes(e.target.value.slice(0, MAX_NPC_NOTES_LENGTH))
                    }
                    maxLength={MAX_NPC_NOTES_LENGTH}
                    rows={2}
                    placeholder="Note narrative o tratto PNG (opzionale, es. Parla sempre in rima)"
                    aria-label="Note o tratto narrativo PNG"
                    className="w-full resize-none rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-2 text-xs text-[var(--pr-text)]"
                  />
                  {npcNotes.length > 0 && (
                    <div className="font-mono-num text-right text-[10px] text-[var(--pr-text-muted)]">
                      {npcNotes.length}/{MAX_NPC_NOTES_LENGTH}
                    </div>
                  )}
                </div>

                <div className="space-y-3 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--pr-text)]">
                      Squadra PNG ({npcDraftTeam.length}/6)
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        aria-expanded={inlineAdderOpen}
                        aria-controls={
                          inlineAdderOpen ? 'npc-inline-pokemon-adder' : undefined
                        }
                        onClick={() => setInlineAdderOpen((open) => !open)}
                        className="pr-target-min inline-flex items-center gap-1 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1 text-xs font-bold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {inlineAdderOpen
                            ? 'Nascondi Selettore'
                            : 'Aggiungi Pokémon'}
                        </span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 transition-transform ${
                            inlineAdderOpen ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                      {preview && (
                        <button
                          type="button"
                          disabled={isTeamFull}
                          onClick={() => {
                            const label = npcName.trim() || 'PNG';
                            setNpcDraftTeam((prev) =>
                              prev.length >= 6
                                ? prev
                                : [
                                    ...prev,
                                    {
                                      ...preview,
                                      instanceId: `npc-pkmn-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                                      nickname: `${preview.nickname} (${label})`,
                                      specialWildTag: 'uncatchable',
                                    },
                                  ],
                            );
                          }}
                          className="pr-target-min inline-flex items-center gap-1 rounded-lg border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-chip-sky-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/25 disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            Aggiungi Anteprima Corrente ({preview.nickname})
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  {inlineAdderOpen && (
                    <div
                      id="npc-inline-pokemon-adder"
                      ref={inlineAdderRef}
                      className="space-y-2.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3"
                    >
                      <SpeciesPicker
                        pokedex={data.pokedex}
                        typeChart={data.typeChart}
                        selectedSpeciesId={effectiveInlineSpeciesId}
                        onSelect={(sp) => setInlineSpeciesId(sp.id)}
                        idPrefix="npc-inline-species"
                        label="Specie Pokémon PNG"
                      />

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div className="space-y-1">
                          <label
                            htmlFor="npc-inline-rank"
                            className="block text-[11px] font-medium text-[var(--pr-text-muted)]"
                          >
                            Rango
                          </label>
                          <select
                            id="npc-inline-rank"
                            aria-label="Rango Pokémon PNG"
                            value={effectiveInlineRank}
                            onChange={(e) =>
                              setInlineRankOverride(e.target.value as RankId)
                            }
                            className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
                          >
                            {RANK_ORDER.map((r) => (
                              <option key={r} value={r}>
                                {(RANK_CONFIGS[r] ?? RANK_CONFIGS.starter).nameIt}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor="npc-inline-archetype"
                            className="block text-[11px] font-medium text-[var(--pr-text-muted)]"
                          >
                            Archetipo
                          </label>
                          <select
                            id="npc-inline-archetype"
                            aria-label="Archetipo Pokémon PNG"
                            value={inlineArchetype}
                            onChange={(e) =>
                              setInlineArchetype(
                                e.target.value as WildArchetype,
                              )
                            }
                            className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
                          >
                            {ARCHETYPE_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor="npc-inline-nickname"
                            className="block text-[11px] font-medium text-[var(--pr-text-muted)]"
                          >
                            Soprannome (opzionale)
                          </label>
                          <input
                            id="npc-inline-nickname"
                            type="text"
                            aria-describedby="npc-inline-nickname-hint"
                            value={inlineNickname}
                            onChange={(e) => setInlineNickname(e.target.value)}
                            placeholder={
                              data.speciesMap[effectiveInlineSpeciesId]?.name ??
                              'Es. Onix di Brock'
                            }
                            className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
                          />
                          <span id="npc-inline-nickname-hint" className="sr-only">
                            Pokémon PNG
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-[var(--pr-text-muted)]">
                          {isTeamFull
                            ? 'Squadra completa (6/6). Rimuovi un membro per aggiungerne altri.'
                            : 'Genera statistiche e mosse da Corebook v3.0 ITA con tag Non Catturabile.'}
                        </span>
                        <button
                          type="button"
                          disabled={
                            isTeamFull ||
                            !effectiveInlineSpeciesId ||
                            isAddingInline
                          }
                          onClick={() => void handleInlineAddClick()}
                          className="pr-target-min inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-gold)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-gold)] hover:opacity-90 disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {isAddingInline
                              ? 'Generazione...'
                              : 'Aggiungi alla Squadra'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}

                  {npcDraftTeam.length === 0 ? (
                    <p className="text-[11px] text-[var(--pr-text-muted)]">
                      Usa il selettore Pokémon qui sopra per aggiungere da 1 a 6
                      membri direttamente alla squadra PNG, oppure salva senza
                      squadra per creare un PNG narrativo o civile.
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
                            className="pr-btn-compact rounded border border-[var(--pr-accent-crimson)]/30 p-1 text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/15"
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
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-gold)] px-4 py-2 text-xs font-bold text-[var(--pr-on-gold)] hover:opacity-90 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {editingNpcId ? 'Salva Modifiche PNG' : 'Crea PNG nel Roster'}
                    </span>
                  </button>
                </div>
    </section>
  );
});
