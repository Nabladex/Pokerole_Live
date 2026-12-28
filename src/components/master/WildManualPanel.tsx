import { RANK_CONFIGS, RANK_ORDER, calculateDerivedStats, getEffectiveAttributeMax } from '../../engine';
import type { PokemonInstance, PokemonSkillKey, RankId, WildArchetype } from '../../types';
import { DotTrack } from '../DotTrack';
import { PokemonSprite } from '../PokemonSprite';
import { RankBadge } from '../RankBadge';
import { SpeciesPicker } from '../SpeciesPicker';
import { TypeBadge } from '../TypeBadge';
import { HpHeartIcon, PokeballIcon } from '../icons';
import { StatusMessage } from '../ui/StatusMessage';
import { ARCHETYPE_OPTIONS, PHYSICAL_ATTRS, SKILL_LABELS } from './constants';
import { BookmarkPlus, Crown, Dices, RefreshCw, Swords } from 'lucide-react';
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
>;

export function WildManualPanel({
  activeDefenseMode,
  archetype,
  data,
  handleGenerate,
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

                <div>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                    Mosse ({(preview.knownMoveIds ?? []).length})
                  </h3>
                  <div className="space-y-1.5">
                    {(preview.knownMoveIds ?? []).map((mId) => {
                      const m = data.movesMap[mId];
                      if (!m) return null;
                      return (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-1.5 text-xs"
                        >
                          <span className="font-semibold text-[var(--pr-text)]">
                            {m.nameIt}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <TypeBadge
                              type={m.type}
                              typeChart={data.typeChart}
                              size="sm"
                            />
                            {m.power > 0 && (
                              <span className="font-mono-num text-[var(--pr-text-muted)]">
                                Pot {m.power}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
