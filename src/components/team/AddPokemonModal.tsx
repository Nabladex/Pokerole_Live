import { X } from 'lucide-react';
import { RANK_ORDER } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import {
  getLocalizedAbilityEffect,
  getLocalizedAbilityName,
  getLocalizedRankLabel,
  getLocalizedSpeciesName,
  useI18n,
} from '../../i18n';
import { getLocalizedSubtreeLangProps } from '../../i18n/unlocalizedLang';
import type { RankId } from '../../types';
import { PokeballIcon } from '../icons';
import { SpeciesPicker } from '../SpeciesPicker';
import { useModalDialog } from '../ui/useModalDialog';
import type { TeamTabCtx } from './useTeamTabController';

interface AddPokemonModalProps {
  ctx: TeamTabCtx;
  data: GameData;
}

export function AddPokemonModal({ ctx, data }: AddPokemonModalProps) {
  const { lang, t } = useI18n();
  const localizedLangProps = getLocalizedSubtreeLangProps(lang);
  const {
    addModalOpen,
    addTitleId,
    createPokemonBusy = false,
    handleCloseAddModal,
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

  const {
    dialogRef: addDialogRef,
    requestClose: requestCloseAddModal,
    handleCancel: handleAddDialogCancel,
    handleClose: handleAddDialogClose,
  } = useModalDialog({
    open: addModalOpen ?? true,
    onClose: handleCloseAddModal ?? (() => setAddModalOpen?.(false)),
  });

  return (
    <>
      {/* Add Pokémon Modal */}
      <dialog
        {...localizedLangProps}
        ref={addDialogRef}
        aria-labelledby={addTitleId}
        onCancel={handleAddDialogCancel}
        onClose={handleAddDialogClose}
        onClick={(e) => {
          if (e.target === e.currentTarget) setAddModalOpen(false);
        }}
        className="pr-dialog max-h-[90dvh] overflow-y-auto"
      >
        <div className="pr-sheet-header px-5 py-4">
          <h2 id={addTitleId} className="font-display flex items-center gap-2 text-lg font-bold text-[var(--pr-text)]">
            <PokeballIcon size={18} className="shrink-0 text-[var(--pr-accent-crimson-text)]" />
            <span>{t('team.addModal.title')}</span>
          </h2>
          <button
            type="button"
            onClick={requestCloseAddModal}
            aria-label={t('team.addModal.closeAria')}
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
            label={t('team.addModal.speciesLabel')}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="add-nickname"
                className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
              >
                {t('team.addModal.nicknameLabel')}
              </label>
              <input
                id="add-nickname"
                type="text"
                value={newNickname}
                onChange={(e) => setNewNickname(e.target.value)}
                placeholder={getLocalizedSpeciesName(
                  data.speciesMap[newSpeciesId],
                  lang,
                )}
                className="pr-input"
              />
            </div>

            <div>
              <label
                htmlFor="add-rank"
                className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
              >
                {t('team.addModal.initialRankLabel')}
              </label>
              <select
                id="add-rank"
                value={newRank}
                onChange={(e) => setNewRank(e.target.value as RankId)}
                className="pr-input"
              >
                {RANK_ORDER.map((r) => (
                  <option key={r} value={r}>
                    {getLocalizedRankLabel(r, lang)}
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
              {t('team.addModal.abilityLabel')}
            </label>
            <select
              id="add-ability"
              value={newAbilityId}
              onChange={(e) => setNewAbilityId(e.target.value)}
              className="pr-input"
            >
              {(data.speciesMap[newSpeciesId]?.abilities ?? []).map((ab) => (
                <option key={ab} value={ab}>
                  {data.abilitiesMap[ab]
                    ? getLocalizedAbilityName(data.abilitiesMap[ab], lang)
                    : ab}
                </option>
              ))}
            </select>
            {data.abilitiesMap[newAbilityId] && (
              <p className="mt-1.5 text-xs text-[var(--pr-text-muted)]">
                {getLocalizedAbilityEffect(data.abilitiesMap[newAbilityId], lang)}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-[var(--pr-border)] pt-3">
            <button
              type="button"
              onClick={requestCloseAddModal}
              className="pr-btn-secondary text-sm"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={createPokemonBusy}
              className="pr-btn-primary text-sm"
            >
              {t('team.addModal.submit')}
            </button>
          </div>
        </form>
      </dialog>

    </>
  );
}
