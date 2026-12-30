import { memo, useId, useMemo, useState } from 'react';
import {
  RANK_CONFIGS,
  RANK_ORDER,
  calculateDerivedStats,
  getEffectiveAttributeMax,
  getRankIndex,
  rerollWildMoves,
} from '../../engine';
import type { MoveData, PokemonInstance, PokemonSkillKey, RankId, WildArchetype } from '../../types';
import { DotTrack } from '../DotTrack';
import { PokemonSprite } from '../PokemonSprite';
import { RankBadge } from '../RankBadge';
import { SpeciesPicker } from '../SpeciesPicker';
import { TypeBadge } from '../TypeBadge';
import { HpHeartIcon, PokeballIcon } from '../icons';
import { StatusMessage } from '../ui/StatusMessage';
import { ARCHETYPE_OPTIONS, PHYSICAL_ATTRS, SKILL_LABELS } from './constants';
import { BookmarkPlus, Crown, Dices, Plus, RefreshCw, Search, Swords, X } from 'lucide-react';
import type { MasterTabCtx } from './useMasterTabController';

export type WildManualPanelProps = Pick<
  MasterTabCtx,
  | 'activeDefenseMode'
  | 'archetype'
  | 'data'
  | 'handleGenerate'
  | 'handleSaveWild'
  | 'handleSendWildToArena'
  | 'isActionBusy'
  | 'isAlpha'
  | 'nickname'
  | 'preview'
  | 'previewDerived'
  | 'previewSpecies'
  | 'rank'
  | 'savedNotice'
  | 'setArchetype'
  | 'setIsAlpha'
  | 'setNickname'
  | 'setPreview'
  | 'setRank'
  | 'setSpecialWildTag'
  | 'setSpeciesId'
  | 'specialWildTag'
  | 'speciesId'
> & {
  handleRerollPreviewMoves?: MasterTabCtx['handleRerollPreviewMoves'];
};

export const WildManualPanel = memo(function WildManualPanel({
  activeDefenseMode,
  archetype,
  data,
  handleGenerate,
  handleRerollPreviewMoves,
  handleSaveWild,
  handleSendWildToArena,
  isActionBusy,
  isAlpha,
  nickname,
  preview,
  previewDerived,
  previewSpecies,
  rank,
  savedNotice,
  setArchetype,
  setIsAlpha,
  setNickname,
  setPreview,
  setRank,
  setSpecialWildTag,
  setSpeciesId,
  specialWildTag,
  speciesId,
}: WildManualPanelProps) {
  const [movePickerOpen, setMovePickerOpen] = useState(false);
  const [movePickerMode, setMovePickerMode] = useState<'species' | 'all'>('species');
  const [moveSearchQuery, setMoveSearchQuery] = useState('');
  const [moveVisibleLimit, setMoveVisibleLimit] = useState(40);
  const moveSearchInputId = useId();
  const movePickerPanelId = useId();

  const knownMoveIds = useMemo(
    () => preview?.knownMoveIds ?? [],
    [preview?.knownMoveIds],
  );
  const knownMoveSet = useMemo(() => new Set(knownMoveIds), [knownMoveIds]);

  const speciesMoves = useMemo(() => {
    if (!previewSpecies) return [] as Array<{ move: MoveData; learnRank: RankId }>;
    const seen = new Set<string>();
    const entries: Array<{ move: MoveData; learnRank: RankId }> = [];
    for (const entry of previewSpecies.learnset ?? []) {
      if (seen.has(entry.moveId)) continue;
      const move = data.movesMap[entry.moveId];
      if (!move) continue;
      seen.add(entry.moveId);
      entries.push({ move, learnRank: entry.rank });
    }
    return entries.sort((a, b) => {
      const rankDiff = getRankIndex(a.learnRank) - getRankIndex(b.learnRank);
      if (rankDiff !== 0) return rankDiff;
      return a.move.nameIt.localeCompare(b.move.nameIt, 'it');
    });
  }, [previewSpecies, data.movesMap]);

  const allMovesSorted = useMemo(
    () =>
      [...data.moves].sort((a, b) => a.nameIt.localeCompare(b.nameIt, 'it')),
    [data.moves],
  );

  const filteredPickerMoves = useMemo(() => {
    const query = moveSearchQuery.trim().toLowerCase();
    const source: Array<{ move: MoveData; learnRank?: RankId }> =
      movePickerMode === 'species'
        ? speciesMoves
        : allMovesSorted.map((move) => ({ move }));
    if (!query) return source;
    return source.filter(({ move }) => {
      const nameIt = move.nameIt.toLowerCase();
      const nameEn = move.name.toLowerCase();
      const id = move.id.toLowerCase();
      return (
        nameIt.includes(query) || nameEn.includes(query) || id.includes(query)
      );
    });
  }, [allMovesSorted, movePickerMode, moveSearchQuery, speciesMoves]);

  const handleRemoveMove = (moveId: string) => {
    setPreview((prev) =>
      prev
        ? {
            ...prev,
            knownMoveIds: (prev.knownMoveIds ?? []).filter(
              (id) => id !== moveId,
            ),
          }
        : null,
    );
  };

  const handleAddMove = (moveId: string) => {
    setPreview((prev) => {
      if (!prev) return null;
      const current = prev.knownMoveIds ?? [];
      if (current.includes(moveId)) return prev;
      return {
        ...prev,
        knownMoveIds: [...current, moveId],
      };
    });
  };

  const handleRerollMoves = () => {
    if (handleRerollPreviewMoves) {
      void handleRerollPreviewMoves();
      return;
    }
    if (!preview || !previewSpecies) return;
    const nextMoveIds = rerollWildMoves(preview, previewSpecies, data.movesMap);
    setPreview((prev) =>
      prev ? { ...prev, knownMoveIds: nextMoveIds } : null,
    );
  };

  const maxKnownMoves = previewDerived?.maxKnownMoves ?? 4;
  const isOverMoveCap = knownMoveIds.length > maxKnownMoves;

  return (
    <>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Generator Form */}
        <form
          onSubmit={handleGenerate}
          className="space-y-4 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-5 lg:col-span-5"
        >
          <div className="flex items-center gap-2 border-b border-[var(--pr-border)] pb-3">
            <Crown className="h-5 w-5 text-[var(--pr-accent-gold)]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[var(--pr-text)]">
              Parametri Selvatico
            </h2>
          </div>

          <SpeciesPicker
            pokedex={data.pokedex}
            typeChart={data.typeChart}
            selectedSpeciesId={speciesId}
            onSelect={(sp) => {
              setSpeciesId(sp.id);
              setRank(sp.suggestedRank);
            }}
            idPrefix="master-species"
            label="Specie Pokémon Selvatico"
          />

          <div>
            <label
              htmlFor="master-rank"
              className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
            >
              Rango
            </label>
            <select
              id="master-rank"
              value={rank}
              onChange={(e) => setRank(e.target.value as RankId)}
              className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-3 py-2 text-sm text-[var(--pr-text)]"
            >
              {RANK_ORDER.map((r) => {
                const cfg = RANK_CONFIGS[r] ?? RANK_CONFIGS.starter;
                return (
                  <option key={r} value={r}>
                    {cfg.nameIt} (+{cfg.attributePoints} Attr, +{cfg.skillPoints}{' '}
                    Abilità • Cattura: {cfg.catchRequired} succ.)
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label
              htmlFor="master-archetype"
              className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
            >
              Distribuzione Punti (Archetipo)
            </label>
            <select
              id="master-archetype"
              value={archetype}
              onChange={(e) => setArchetype(e.target.value as WildArchetype)}
              className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-3 py-2 text-sm text-[var(--pr-text)]"
            >
              {ARCHETYPE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="master-nickname"
              className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
            >
              Nome Incontro (opzionale)
            </label>
            <input
              id="master-nickname"
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder={`${data.speciesMap[speciesId]?.name ?? 'Pokémon'} Selvatico`}
              className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-3 py-2 text-sm text-[var(--pr-text)]"
            />
          </div>

          <label className="inline-flex min-h-6 cursor-pointer items-center gap-2 text-xs text-[var(--pr-text)]">
            <input
              type="checkbox"
              checked={isAlpha}
              onChange={(e) => {
                const checked = e.target.checked;
                setIsAlpha(checked);
                setPreview((prev) => {
                  if (!prev) return null;
                  const sp = data.speciesMap[prev.speciesId];
                  const next = { ...prev, isAlpha: checked };
                  if (!sp) return next;
                  const stats = calculateDerivedStats(
                    next,
                    sp,
                    activeDefenseMode,
                  );
                  return {
                    ...next,
                    currentHp: stats.maxHp,
                    currentWill: stats.maxWill,
                  };
                });
              }}
              className="h-4 w-4 rounded accent-[var(--pr-accent-gold)]"
            />
            <span>Pokémon Alfa (+2 PS Base, pag. 101)</span>
          </label>

          <div>
            <label
              htmlFor="wild-special-tag"
              className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
            >
              Flag Master (Boss / Ombra / Non Catturabile)
            </label>
            <select
              id="wild-special-tag"
              value={specialWildTag}
              onChange={(e) => {
                const tag = e.target.value as
                  | 'none'
                  | 'boss'
                  | 'shadow'
                  | 'uncatchable';
                setSpecialWildTag(tag);
                setPreview((prev) =>
                  prev ? { ...prev, specialWildTag: tag } : null,
                );
              }}
              className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-3 py-2 text-xs text-[var(--pr-text)]"
            >
              <option value="none">Selvatico Standard</option>
              <option value="boss">Boss (+2 Difficoltà Cattura)</option>
              <option value="shadow">Ombra / Shadow (+2 Difficoltà Cattura)</option>
              <option value="uncatchable">Non Catturabile (Bloccato)</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={!data.speciesMap[speciesId]}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--pr-accent-crimson)] px-4 py-2.5 text-sm font-semibold text-[var(--pr-on-crimson)] transition-colors hover:bg-[var(--pr-accent-crimson-hover)] disabled:opacity-50"
          >
            <Dices className="h-4 w-4" aria-hidden="true" />
            <span>Genera Pokémon Selvatico</span>
          </button>
        </form>

        {/* Preview Panel */}
        {!preview || !previewSpecies || !previewDerived ? (
          <section
            aria-label="Anteprima Pokémon generato"
            className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-6 text-center text-xs text-[var(--pr-text-muted)] lg:col-span-7"
          >
            <PokeballIcon size={24} className="text-[var(--pr-text-subtle)]" />
            <p className="font-semibold text-[var(--pr-text)]">
              {data.pokedex.length === 0
                ? 'Pokédex vuoto: nessuna specie disponibile per generare un selvatico.'
                : 'Seleziona una specie e premi "Genera Pokémon Selvatico".'}
            </p>
          </section>
        ) : (
          <section
            aria-label="Anteprima Pokémon generato"
            className="space-y-4 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-5 lg:col-span-7"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--pr-border)] pb-4">
              <div className="flex min-w-0 items-center gap-3">
                <PokemonSprite
                  species={previewSpecies}
                  typeChart={data.typeChart}
                  size="lg"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display truncate text-xl font-bold text-[var(--pr-text)]">
                      {preview.nickname}
                    </h2>
                    {preview.isAlpha && (
                      <span className="rounded bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-xs font-bold text-[var(--pr-accent-gold-text)]">
                        ALFA
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {previewSpecies.types.map((t) => (
                      <TypeBadge
                        key={t}
                        type={t}
                        typeChart={data.typeChart}
                        size="sm"
                      />
                    ))}
                    <RankBadge rank={preview.rank} showTier />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleGenerate()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-3 py-2 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Rigenera</span>
                </button>

                <button
                  type="button"
                  disabled={isActionBusy(`wild-save:${preview.instanceId}`)}
                  onClick={() => void handleSaveWild(preview)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-3 py-2 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-50"
                >
                  <BookmarkPlus className="h-3.5 w-3.5 text-[var(--pr-accent-gold)]" aria-hidden="true" />
                  <span>Salva</span>
                </button>

                <button
                  type="button"
                  disabled={isActionBusy(`wild-arena:${preview.instanceId}`)}
                  onClick={() => void handleSendWildToArena(preview)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-gold)] px-3.5 py-2 text-xs font-bold text-[var(--pr-on-gold)] hover:opacity-90 disabled:opacity-50"
                >
                  <Swords className="h-4 w-4" aria-hidden="true" />
                  <span>Invia nell&apos;Arena come Nemico</span>
                </button>
              </div>
            </div>

            <StatusMessage
              variant="status"
              className="text-xs font-medium text-[var(--pr-accent-emerald)]"
            >
              {savedNotice}
            </StatusMessage>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="pr-panel-inset px-3 py-2">
                <div className="flex items-center gap-1 text-[11px] text-[var(--pr-text-muted)]">
                  <HpHeartIcon
                    size={12}
                    className="text-[var(--pr-accent-crimson-text)]"
                  />
                  <span>PS Max</span>
                </div>
                <div className="font-mono-num text-base font-bold text-[var(--pr-text)]">
                  {previewDerived.maxHp}
                </div>
              </div>
              <div className="pr-panel-inset px-3 py-2">
                <div className="text-[11px] text-[var(--pr-text-muted)]">
                  Dif / D.Sp
                </div>
                <div className="font-mono-num text-base font-bold text-[var(--pr-text)]">
                  {previewDerived.baseDefense} / {previewDerived.baseSpDefense}
                </div>
              </div>
              <div className="pr-panel-inset px-3 py-2">
                <div className="text-[11px] text-[var(--pr-text-muted)]">
                  Iniz / Schivata
                </div>
                <div className="font-mono-num text-base font-bold text-[var(--pr-text)]">
                  {previewDerived.baseInitiative} / {previewDerived.evasionPool}d6
                </div>
              </div>
              <div className="pr-panel-inset px-3 py-2">
                <div className="flex items-center gap-1 text-[11px] text-[var(--pr-text-muted)]">
                  <PokeballIcon
                    size={12}
                    className="text-[var(--pr-accent-gold)]"
                  />
                  <span>Cattura Richiesta</span>
                </div>
                <div className="font-mono-num text-base font-bold text-[var(--pr-accent-gold)]">
                  {(RANK_CONFIGS[preview.rank] ?? RANK_CONFIGS.starter)
                    .catchRequired}{' '}
                  succ.
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-2.5 text-xs">
                <label
                  htmlFor="master-preview-ability"
                  className="mb-1 block font-semibold text-[var(--pr-text-muted)]"
                >
                  Abilità (modificabile)
                </label>
                <select
                  id="master-preview-ability"
                  value={preview.abilityId}
                  onChange={(e) =>
                    setPreview((p) =>
                      p ? { ...p, abilityId: e.target.value } : null,
                    )
                  }
                  className="min-h-6 w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                >
                  {previewSpecies.abilities.map((abId) => (
                    <option key={abId} value={abId}>
                      {data.abilitiesMap[abId]?.nameIt ?? abId}
                    </option>
                  ))}
                </select>
              </div>
              <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-2.5 text-xs">
                <label
                  htmlFor="master-preview-held"
                  className="mb-1 block font-semibold text-[var(--pr-text-muted)]"
                >
                  Strumento Tenuto (opzionale)
                </label>
                <select
                  id="master-preview-held"
                  value={preview.heldItem ?? ''}
                  onChange={(e) =>
                    setPreview((p) =>
                      p
                        ? {
                            ...p,
                            heldItem: e.target.value || undefined,
                          }
                        : null,
                    )
                  }
                  className="min-h-6 w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                >
                  <option value="">— Nessuno —</option>
                  {data.items
                    .filter((it) => it.category === 'held')
                    .map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.nameIt}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  Attributi (modificabili a mano)
                </h3>
                {PHYSICAL_ATTRS.map(({ key, label }) => {
                  const cap = getEffectiveAttributeMax(
                    previewSpecies,
                    preview.rank,
                    key,
                  );
                  const minVal = previewSpecies.attributes?.[key]?.min ?? 1;
                  const curVal = preview.attributes?.[key] ?? minVal;
                  return (
                    <DotTrack
                      key={key}
                      label={label}
                      value={curVal}
                      min={minVal}
                      max={cap}
                      onDecrement={() =>
                        setPreview((p) => {
                          if (!p) return null;
                          const next: PokemonInstance = {
                            ...p,
                            attributes: {
                              ...(p.attributes ?? {}),
                              [key]: Math.max(
                                minVal,
                                (p.attributes?.[key] ?? minVal) - 1,
                              ),
                            },
                          };
                          const stats = calculateDerivedStats(
                            next,
                            previewSpecies,
                            activeDefenseMode,
                          );
                          return {
                            ...next,
                            currentHp: stats.maxHp,
                            currentWill: stats.maxWill,
                          };
                        })
                      }
                      onIncrement={() =>
                        setPreview((p) => {
                          if (!p) return null;
                          const next: PokemonInstance = {
                            ...p,
                            attributes: {
                              ...(p.attributes ?? {}),
                              [key]: Math.min(
                                cap,
                                (p.attributes?.[key] ?? minVal) + 1,
                              ),
                            },
                          };
                          const stats = calculateDerivedStats(
                            next,
                            previewSpecies,
                            activeDefenseMode,
                          );
                          return {
                            ...next,
                            currentHp: stats.maxHp,
                            currentWill: stats.maxWill,
                          };
                        })
                      }
                    />
                  );
                })}
              </div>

              <div className="space-y-3">
                <div>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                    Abilità Principali
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      Object.entries(preview.skills ?? {}) as Array<
                        [PokemonSkillKey, number]
                      >
                    )
                      .filter(([, val]) => val > 0)
                      .map(([k, val]) => (
                        <span
                          key={k}
                          className="font-mono-num rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2.5 py-1 text-xs text-[var(--pr-text)]"
                        >
                          {SKILL_LABELS[k]}: <strong>{val}</strong>
                        </span>
                      ))}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                        Mosse
                      </h3>
                      <span
                        className={`font-mono-num rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          isOverMoveCap
                            ? 'border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                            : 'border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
                        }`}
                      >
                        {knownMoveIds.length} / {maxKnownMoves}
                        {isOverMoveCap ? ' (Override Master)' : ''}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleRerollMoves}
                        title="Genera un nuovo set di mosse dal learnset della specie"
                        className="inline-flex min-h-6 items-center gap-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        <span>Cambia Mosse</span>
                      </button>
                      <button
                        type="button"
                        aria-expanded={movePickerOpen}
                        aria-controls={movePickerOpen ? movePickerPanelId : undefined}
                        onClick={() => setMovePickerOpen((open) => !open)}
                        className={`inline-flex min-h-6 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          movePickerOpen
                            ? 'border border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)] hover:bg-[var(--pr-accent-crimson-hover)]'
                            : 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)] hover:bg-[var(--pr-accent-crimson-hover)]'
                        }`}
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        <span>Aggiungi Mossa</span>
                      </button>
                    </div>
                  </div>

                  {knownMoveIds.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-3 py-2 text-xs text-[var(--pr-text-muted)]">
                      Nessuna mossa selezionata. Usa &quot;+ Aggiungi Mossa&quot; o &quot;Cambia Mosse&quot;.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {knownMoveIds.map((mId) => {
                        const m = data.movesMap[mId];
                        if (!m) return null;
                        return (
                          <div
                            key={m.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-1.5 text-xs"
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className="truncate font-semibold text-[var(--pr-text)]">
                                {m.nameIt}
                              </span>
                              <TypeBadge
                                type={m.type}
                                typeChart={data.typeChart}
                                size="sm"
                              />
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <span className="font-mono-num text-[var(--pr-text-muted)]">
                                {m.power > 0 ? `Pot ${m.power}` : 'Pot -'}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveMove(m.id)}
                                aria-label={`Rimuovi ${m.nameIt}`}
                                title="Rimuovi mossa"
                                className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--pr-text-muted)] transition-colors hover:bg-[var(--pr-chip-crimson-bg)] hover:text-[var(--pr-accent-crimson-text)]"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {movePickerOpen && (
                    <div
                      id={movePickerPanelId}
                      className="pr-panel-inset space-y-2.5 rounded-xl p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <fieldset
                          aria-label="Modalità elenco mosse"
                          className="inline-flex rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-0.5"
                        >
                          <button
                            type="button"
                            aria-pressed={movePickerMode === 'species'}
                            onClick={() => {
                              setMovePickerMode('species');
                              setMoveVisibleLimit(40);
                            }}
                            className={`min-h-6 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              movePickerMode === 'species'
                                ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)]'
                                : 'text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                            }`}
                          >
                            Lista Specie ({speciesMoves.length})
                          </button>
                          <button
                            type="button"
                            aria-pressed={movePickerMode === 'all'}
                            onClick={() => {
                              setMovePickerMode('all');
                              setMoveVisibleLimit(40);
                            }}
                            className={`min-h-6 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              movePickerMode === 'all'
                                ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)]'
                                : 'text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                            }`}
                          >
                            Tutte le Mosse ({data.moves.length})
                          </button>
                        </fieldset>

                        <div className="relative min-w-[150px] flex-1">
                          <label htmlFor={moveSearchInputId} className="sr-only">
                            Cerca mossa per nome italiano o inglese
                          </label>
                          <Search
                            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--pr-text-muted)]"
                            aria-hidden="true"
                          />
                          <input
                            id={moveSearchInputId}
                            type="search"
                            value={moveSearchQuery}
                            onChange={(e) => {
                              setMoveSearchQuery(e.target.value);
                              setMoveVisibleLimit(40);
                            }}
                            placeholder="Cerca mossa (IT / EN)..."
                            className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] py-1 pl-8 pr-2.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                          />
                        </div>
                      </div>

                      {filteredPickerMoves.length === 0 ? (
                        <p className="py-2 text-center text-xs text-[var(--pr-text-muted)]">
                          {movePickerMode === 'species' && speciesMoves.length === 0
                            ? 'Nessuna mossa nel learnset della specie. Passa a "Tutte le Mosse".'
                            : 'Nessuna mossa trovata per questa ricerca.'}
                        </p>
                      ) : (
                        <div className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
                          {filteredPickerMoves
                            .slice(0, moveVisibleLimit)
                            .map(({ move }) => {
                              const isAdded = knownMoveSet.has(move.id);
                              return (
                                <div
                                  key={move.id}
                                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs"
                                >
                                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                    <span className="truncate font-medium text-[var(--pr-text)]">
                                      {move.nameIt}
                                    </span>
                                    <TypeBadge
                                      type={move.type}
                                      typeChart={data.typeChart}
                                      size="sm"
                                    />
                                    <span className="font-mono-num text-[11px] text-[var(--pr-text-muted)]">
                                      {move.power > 0 ? `Pot ${move.power}` : 'Pot -'}
                                    </span>
                                  </div>
                                  {isAdded ? (
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveMove(move.id)}
                                      aria-label={`Aggiunta: rimuovi ${move.nameIt}`}
                                      title="Clicca per rimuovere"
                                      className="min-h-6 shrink-0 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)] transition-colors hover:border-[var(--pr-accent-crimson)]/45 hover:bg-[var(--pr-chip-crimson-bg)] hover:text-[var(--pr-accent-crimson-text)]"
                                    >
                                      Aggiunta
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleAddMove(move.id)}
                                      className="min-h-6 shrink-0 rounded-md bg-[var(--pr-accent-crimson)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-on-crimson)] transition-colors hover:bg-[var(--pr-accent-crimson-hover)]"
                                    >
                                      + Aggiungi
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          {filteredPickerMoves.length > moveVisibleLimit && (
                            <button
                              type="button"
                              onClick={() => setMoveVisibleLimit((n) => n + 40)}
                              className="min-h-6 w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] py-1.5 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                            >
                              Mostra altre ({filteredPickerMoves.length - moveVisibleLimit} rimanenti)
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </>
  );
});
