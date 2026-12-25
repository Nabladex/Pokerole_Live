import { X } from 'lucide-react';
import { RANK_CONFIGS, RANK_ORDER } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import type { RankId } from '../../types';
import { PokeballIcon } from '../icons';
import { SpeciesPicker } from '../SpeciesPicker';
import type { TeamTabCtx } from './useTeamTabController';

interface AddPokemonModalProps {
  ctx: TeamTabCtx;
  data: GameData;
}

export function AddPokemonModal({ ctx, data }: AddPokemonModalProps) {
  const {
    addDialogRef,
    addTitleId,
    handleCreatePokemon,
    newAbilityId,
    newNickname,
    newRank,
    newSpeciesId,
    setAddModalOpen,
    setNewAbilityId,
    setNewNickname,
    setNewRank,
    setNewSpeciesId,
  } = ctx;

  return (
    <>
      {/* Add Pokémon Modal */}
      <dialog
        ref={addDialogRef}
        aria-labelledby={addTitleId}
        onClose={() => setAddModalOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setAddModalOpen(false);
        }}
        className="pr-dialog max-h-[90dvh] overflow-y-auto"
      >
        <div className="pr-sheet-header px-5 py-4">
          <h2 id={addTitleId} className="font-display flex items-center gap-2 text-lg font-bold text-[var(--pr-text)]">
            <PokeballIcon size={18} className="shrink-0 text-[var(--pr-accent-crimson-text)]" />
            <span>Aggiungi Pokémon dal Pokédex</span>
          </h2>
          <button
            type="button"
            onClick={() => setAddModalOpen(false)}
            aria-label="Chiudi finestra"
            className="pr-btn-secondary h-8 w-8 p-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleCreatePokemon} className="space-y-4 p-5">
          <SpeciesPicker
            pokedex={data.pokedex}
            typeChart={data.typeChart}
            selectedSpeciesId={newSpeciesId}
            onSelect={(sp) => {
              setNewSpeciesId(sp.id);
              setNewAbilityId(sp.abilities[0] ?? '');
            }}
            idPrefix="team-add-species"
            label="Specie"
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="add-nickname"
                className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
              >
                Soprannome (opzionale)
              </label>
              <input
                id="add-nickname"
                type="text"
                value={newNickname}
                onChange={(e) => setNewNickname(e.target.value)}
                placeholder={data.speciesMap[newSpeciesId]?.name ?? ''}
                className="pr-input"
              />
            </div>

            <div>
              <label
                htmlFor="add-rank"
                className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
              >
                Rango Iniziale
              </label>
              <select
                id="add-rank"
                value={newRank}
                onChange={(e) => setNewRank(e.target.value as RankId)}
                className="pr-input"
              >
                {RANK_ORDER.map((r) => (
                  <option key={r} value={r}>
                    {(RANK_CONFIGS[r] ?? RANK_CONFIGS.starter).nameIt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="add-ability"
              className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
            >
              Abilità
            </label>
            <select
              id="add-ability"
              value={newAbilityId}
              onChange={(e) => setNewAbilityId(e.target.value)}
              className="pr-input"
            >
              {(data.speciesMap[newSpeciesId]?.abilities ?? []).map((ab) => (
                <option key={ab} value={ab}>
                  {data.abilitiesMap[ab]?.nameIt ?? ab}
                </option>
              ))}
            </select>
            {data.abilitiesMap[newAbilityId] && (
              <p className="mt-1.5 text-xs text-[var(--pr-text-muted)]">
                {data.abilitiesMap[newAbilityId].effectIt}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-[var(--pr-border)] pt-3">
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="pr-btn-secondary text-sm"
            >
              Annulla
            </button>
            <button
              type="submit"
              className="pr-btn-primary text-sm"
            >
              Aggiungi in Squadra
            </button>
          </div>
        </form>
      </dialog>

    </>
  );
}
