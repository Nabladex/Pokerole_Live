import { memo } from 'react';
import {
  HABITAT_CONFIGS,
  type HabitatId,
  RANK_CONFIGS,
  RANK_ORDER,
  generateHabitatEncounter,
  generateHordeEncounter,
  pickSpeciesForHabitat,
} from '../../engine';
import {
  ensureSpeciesDetails,
  resolveSpeciesWithDetails,
} from '../../hooks/useGameData';
import type { RankId } from '../../types';
import { PokemonSprite } from '../PokemonSprite';
import { RankBadge } from '../RankBadge';
import { TypeBadge } from '../TypeBadge';
import { HpHeartIcon, PokeballIcon, WillShieldIcon } from '../icons';
import { StatusMessage } from '../ui/StatusMessage';
import { BookmarkPlus, RefreshCw, SlidersHorizontal, Swords } from 'lucide-react';
import type { MasterTabCtx } from './useMasterTabController';

export type WildHabitatPanelProps = Pick<
  MasterTabCtx,
  | 'activeDefenseMode'
  | 'data'
  | 'deployMultiFormationToArena'
  | 'handleSaveWild'
  | 'handleSendWildToArena'
  | 'hordeCount'
  | 'isActionBusy'
  | 'preview'
  | 'previewDerived'
  | 'previewSpecies'
  | 'rank'
  | 'runBusyAction'
  | 'savedNotice'
  | 'saveWildBatch'
  | 'selectedHabitat'
  | 'setHordeCount'
  | 'setIsAlpha'
  | 'setPreview'
  | 'setRank'
  | 'setSavedNotice'
  | 'setSelectedHabitat'
  | 'setSpecialWildTag'
  | 'setSpeciesId'
  | 'setWildSubTab'
  | 'showMasterToast'
  | 'speciesId'
>;

export const WildHabitatPanel = memo(function WildHabitatPanel({
  activeDefenseMode,
  data,
  deployMultiFormationToArena,
  handleSaveWild,
  handleSendWildToArena,
  hordeCount,
  isActionBusy,
  preview,
  previewDerived,
  previewSpecies,
  rank,
  runBusyAction,
  savedNotice,
  saveWildBatch,
  selectedHabitat,
  setHordeCount,
  setIsAlpha,
  setPreview,
  setRank,
  setSavedNotice,
  setSelectedHabitat,
  setSpecialWildTag,
  setSpeciesId,
  setWildSubTab,
  showMasterToast,
  speciesId,
}: WildHabitatPanelProps) {
  const handleRollHabitatEncounter = () => {
    if (data.pokedex.length === 0) {
      showMasterToast(
        'Pokédex vuoto: impossibile generare un incontro.',
        'error',
      );
      return;
    }
    const pickedSpecies = pickSpeciesForHabitat(selectedHabitat, data.pokedex);
    void (async () => {
      let hydratedPicked = pickedSpecies;
      if (pickedSpecies) {
        try {
          const details = await ensureSpeciesDetails([pickedSpecies.id]);
          hydratedPicked = resolveSpeciesWithDetails(pickedSpecies, details);
        } catch {
          // Fall back to core data if details fetch fails
        }
      }
      const enc = generateHabitatEncounter(
        selectedHabitat,
        rank,
        data.pokedex,
        data.movesMap,
        activeDefenseMode,
        Math.random,
        hydratedPicked,
      );
      setSpeciesId(enc.species.id);
      setPreview(enc.pokemon);
      setIsAlpha(Boolean(enc.pokemon.isAlpha));
      setSpecialWildTag(enc.pokemon.specialWildTag ?? 'none');
      setSavedNotice(null);
      showMasterToast(
        `🌿 Incontro in ${enc.habitat.nameIt}: apparso ${enc.species.name} (${(RANK_CONFIGS[rank] ?? RANK_CONFIGS.starter).nameIt})!`,
      );
    })();
  };

  return (
    <>
        {/* Generatore 8 Habitat & Orde */}
        <section className="pr-card space-y-3 p-4">
          <h2 className="font-display flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
            <PokeballIcon
              size={16}
              className="text-[var(--pr-accent-emerald)]"
            />
            <span>Incontri per 8 Habitat (p. 610) &amp; Orde (2–5)</span>
          </h2>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <select
              aria-label="Habitat Incontro"
              value={selectedHabitat}
              onChange={(e) => setSelectedHabitat(e.target.value as HabitatId)}
              className="pr-input text-xs"
            >
              {(Object.keys(HABITAT_CONFIGS) as HabitatId[]).map((hid) => (
                <option key={hid} value={hid}>
                  {HABITAT_CONFIGS[hid].nameIt}
                </option>
              ))}
            </select>
            <select
              aria-label="Rango Incontro Habitat"
              value={rank}
              onChange={(e) => setRank(e.target.value as RankId)}
              className="pr-input text-xs"
            >
              {RANK_ORDER.map((r) => {
                const cfg = RANK_CONFIGS[r] ?? RANK_CONFIGS.starter;
                return (
                  <option key={r} value={r}>
                    Rango: {cfg.nameIt}
                  </option>
                );
              })}
            </select>
            <button
              type="button"
              disabled={data.pokedex.length === 0}
              onClick={handleRollHabitatEncounter}
              className="inline-flex items-center justify-center gap-1.5 rounded-[var(--pr-radius-btn)] border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-3 py-2 text-xs font-bold text-[var(--pr-accent-emerald-text)] transition-colors hover:bg-[var(--pr-accent-emerald)]/25 disabled:opacity-50"
            >
              <PokeballIcon size={14} />
              <span>Genera Incontro Habitat</span>
            </button>
          </div>
          <p className="text-[11px] text-[var(--pr-text-muted)]">
            {HABITAT_CONFIGS[selectedHabitat].descriptionIt}
          </p>

          {preview && previewSpecies && previewDerived && (
            <section
              aria-label="Anteprima incontro habitat"
              className="pr-panel-inset space-y-2.5 p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <PokemonSprite
                    species={previewSpecies}
                    typeChart={data.typeChart}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-display truncate text-sm font-bold text-[var(--pr-text)]">
                        {preview.nickname}
                      </h3>
                      {preview.isAlpha && (
                        <span className="rounded bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)]">
                          ALFA
                        </span>
                      )}
                      <RankBadge rank={preview.rank} />
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--pr-text-muted)]">
                      {previewSpecies.types.map((t) => (
                        <TypeBadge
                          key={t}
                          type={t}
                          typeChart={data.typeChart}
                          size="sm"
                        />
                      ))}
                      <span className="font-mono-num inline-flex items-center gap-1">
                        <HpHeartIcon
                          size={11}
                          className="text-[var(--pr-accent-crimson-text)]"
                        />
                        <span>
                          {preview.currentHp}/{previewDerived.maxHp}
                        </span>
                        <span className="text-[var(--pr-text-subtle)]">•</span>
                        <WillShieldIcon
                          size={11}
                          className="text-[var(--pr-accent-violet)]"
                        />
                        <span>
                          {preview.currentWill}/{previewDerived.maxWill}
                        </span>
                        <span className="text-[var(--pr-text-subtle)]">•</span>
                        <span>
                          Dif {previewDerived.effectiveDefense} / DifSp {previewDerived.effectiveSpDefense}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={data.pokedex.length === 0}
                    onClick={handleRollHabitatEncounter}
                    className="pr-btn-secondary px-2.5 py-1.5 text-xs disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Rigenera</span>
                  </button>
                  <button
                    type="button"
                    disabled={isActionBusy(`wild-save:${preview.instanceId}`)}
                    onClick={() => void handleSaveWild(preview)}
                    className="pr-btn-secondary px-2.5 py-1.5 text-xs disabled:opacity-50"
                  >
                    <BookmarkPlus
                      className="h-3.5 w-3.5 text-[var(--pr-accent-gold)]"
                      aria-hidden="true"
                    />
                    <span>Salva</span>
                  </button>
                  <button
                    type="button"
                    disabled={isActionBusy(`wild-arena:${preview.instanceId}`)}
                    onClick={() => void handleSendWildToArena(preview)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-gold)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-gold)] transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    <Swords className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Invia in Arena</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setWildSubTab('manual')}
                    className="pr-btn-secondary px-2.5 py-1.5 text-xs"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Personalizza</span>
                  </button>
                </div>
              </div>

              <StatusMessage
                variant="status"
                className="text-[11px] font-medium text-[var(--pr-accent-emerald)]"
              >
                {savedNotice}
              </StatusMessage>
            </section>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--pr-border)] pt-3">
            <span className="text-xs font-semibold text-[var(--pr-text-muted)]">
              Genera Orda di {data.speciesMap[speciesId]?.name ?? 'Pokémon'}:
            </span>
            <select
              aria-label="Numero Pokémon Orda"
              value={hordeCount}
              onChange={(e) => setHordeCount(Number(e.target.value))}
              className="pr-input !w-auto px-2 py-1 text-xs"
            >
              {[2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} Pokémon
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!data.speciesMap[speciesId] || isActionBusy('horde-save')}
              onClick={() => {
                const sp = data.speciesMap[speciesId];
                if (!sp) return;
                void runBusyAction('horde-save', async () => {
                  let hydratedSp = sp;
                  try {
                    const details = await ensureSpeciesDetails([sp.id]);
                    hydratedSp = resolveSpeciesWithDetails(sp, details);
                  } catch {
                    // Fall back to core data if details fetch fails
                  }
                  const horde = generateHordeEncounter(
                    hydratedSp,
                    rank,
                    hordeCount,
                    data.movesMap,
                    activeDefenseMode,
                  );
                  const saved = await saveWildBatch(horde);
                  if (!saved) return;
                  showMasterToast(
                    `🐾 Orda di ${horde.length}× ${hydratedSp.name} aggiunta agli Incontri!`,
                  );
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-[var(--pr-radius-btn)] border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-crimson-text)] transition-colors hover:bg-[var(--pr-accent-crimson)]/25 disabled:opacity-50"
            >
              <PokeballIcon size={13} />
              <span>Aggiungi Orda agli Incontri</span>
            </button>
            <button
              type="button"
              disabled={!data.speciesMap[speciesId] || isActionBusy('horde-deploy')}
              onClick={() => {
                const sp = data.speciesMap[speciesId];
                if (!sp) return;
                void runBusyAction('horde-deploy', async () => {
                  let hydratedSp = sp;
                  try {
                    const details = await ensureSpeciesDetails([sp.id]);
                    hydratedSp = resolveSpeciesWithDetails(sp, details);
                  } catch {
                    // Fall back to core data if details fetch fails
                  }
                  const horde = generateHordeEncounter(
                    hydratedSp,
                    rank,
                    hordeCount,
                    data.movesMap,
                    activeDefenseMode,
                  );
                  await deployMultiFormationToArena({
                    foePokemons: horde,
                    battleFormat: horde.length >= 3 ? 'horde' : '2v2',
                    wildBatchToSave: horde,
                  });
                });
              }}
              className="pr-btn-primary px-3 py-1.5 text-xs disabled:opacity-50"
            >
              <Swords className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Salva &amp; Schiera Orda in Arena ({hordeCount})</span>
            </button>
          </div>
        </section>
    </>
  );
});
