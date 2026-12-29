import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import combatantQuickEditSource from '../arena/CombatantQuickEditSheet.tsx?raw';
import hotspotEditorSource from '../map/HotspotEditorModal.tsx?raw';
import teamControllerSource from '../team/useTeamTabController.ts?raw';
import addPokemonModalSource from '../team/AddPokemonModal.tsx?raw';
import manageMovesModalSource from '../team/ManageMovesModal.tsx?raw';
import evolutionModalSource from '../team/EvolutionModal.tsx?raw';
import playerArenaControllerSource from '../playerArena/usePlayerArenaController.ts?raw';
import battlefieldHudSource from '../playerArena/BattlefieldHud.tsx?raw';
import playerArenaViewSource from '../PlayerArenaView.tsx?raw';
import playerSummarySheetSource from '../PlayerSummarySheet.tsx?raw';
import { PlayerSummarySheet } from '../PlayerSummarySheet';
import {
  syncAlertDialogOpenState,
  type AlertDialogLike,
  type FocusableActionLike,
} from './confirmAlertDialogHelpers';
import type { DocumentLike, FocusableTriggerLike } from './useModalDialog';
import { calculateDerivedStats } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import type { PokemonInstance, PokemonSpecies } from '../../types';

function createMockTrigger(connected = true) {
  return {
    isConnected: connected,
    focus: vi.fn<(options?: FocusOptions) => void>(),
    closest: vi.fn<(selector: string) => unknown>(() => null),
  };
}

function createMockAlertDialog(initialOpen = false): AlertDialogLike & {
  showModal: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  focus: ReturnType<typeof vi.fn>;
} {
  const dialog = {
    open: initialOpen,
    showModal: vi.fn(() => {
      dialog.open = true;
    }),
    close: vi.fn(() => {
      dialog.open = false;
    }),
    focus: vi.fn(),
  };
  return dialog;
}

describe('ConfirmAlertDialog trigger focus restoration & unmount cleanup', () => {
  it('captures trigger before opening, focuses primary action, and restores trigger focus on close', () => {
    const trigger = createMockTrigger(true);
    const doc: DocumentLike = { activeElement: trigger };
    const dialog = createMockAlertDialog(false);
    const confirmBtn: FocusableActionLike = { disabled: false, focus: vi.fn() };
    const cancelBtn: FocusableActionLike = { disabled: false, focus: vi.fn() };
    const triggerRef = { current: null as FocusableTriggerLike | null };
    const hasClosedSessionRef = { current: false };

    const cleanup = syncAlertDialogOpenState(
      dialog,
      true,
      confirmBtn,
      cancelBtn,
      triggerRef,
      hasClosedSessionRef,
      doc,
    );

    expect(dialog.showModal).toHaveBeenCalledTimes(1);
    expect(confirmBtn.focus).toHaveBeenCalledTimes(1);
    expect(triggerRef.current).toBe(trigger);

    syncAlertDialogOpenState(
      dialog,
      false,
      confirmBtn,
      cancelBtn,
      triggerRef,
      hasClosedSessionRef,
      doc,
    );

    expect(dialog.close).toHaveBeenCalledTimes(1);
    expect(trigger.focus).toHaveBeenCalledTimes(1);
    expect(triggerRef.current).toBeNull();

    // Cleanup after already closed is a no-op
    cleanup();
    expect(dialog.close).toHaveBeenCalledTimes(1);
    expect(trigger.focus).toHaveBeenCalledTimes(1);
  });

  it('closes dialog and restores trigger focus when unmounted while still open', () => {
    const trigger = createMockTrigger(true);
    const doc: DocumentLike = { activeElement: trigger };
    const dialog = createMockAlertDialog(false);
    const confirmBtn: FocusableActionLike = { disabled: false, focus: vi.fn() };
    const triggerRef = { current: null as FocusableTriggerLike | null };
    const hasClosedSessionRef = { current: false };

    const cleanup = syncAlertDialogOpenState(
      dialog,
      true,
      confirmBtn,
      null,
      triggerRef,
      hasClosedSessionRef,
      doc,
    );
    expect(dialog.open).toBe(true);

    cleanup();
    expect(dialog.close).toHaveBeenCalledTimes(1);
    expect(dialog.open).toBe(false);
    expect(trigger.focus).toHaveBeenCalledTimes(1);
    expect(triggerRef.current).toBeNull();
  });
});

describe('Modal unification onto useModalDialog (WCAG 2.2 SC 2.4.3)', () => {
  it('migrates CombatantQuickEditSheet to a native <dialog> driven by useModalDialog with no backdrop button', () => {
    expect(combatantQuickEditSource).toContain('useModalDialog');
    expect(combatantQuickEditSource).toContain('<dialog');
    expect(combatantQuickEditSource).toContain('onCancel={handleCancel}');
    expect(combatantQuickEditSource).toContain('onClose={handleClose}');
    expect(combatantQuickEditSource).toContain(
      'if (e.target === dialogRef.current) requestClose()',
    );
    expect(combatantQuickEditSource).not.toContain('aria-modal="true"');
    expect(combatantQuickEditSource).not.toContain("addEventListener('keydown'");
  });

  it('migrates HotspotEditorModal to useModalDialog with busy: saving Escape guard', () => {
    expect(hotspotEditorSource).toContain('useModalDialog');
    expect(hotspotEditorSource).toContain('busy: saving');
    expect(hotspotEditorSource).toContain('onCancel={handleCancel}');
    expect(hotspotEditorSource).toContain('onClose={handleClose}');
    expect(hotspotEditorSource).toContain('requestClose');
  });

  it('migrates AddPokemonModal, ManageMovesModal, and EvolutionModal onto useModalDialog with evolveBusy guard', () => {
    expect(teamControllerSource).not.toContain('useModalDialog');
    expect(addPokemonModalSource).toContain('useModalDialog');
    expect(addPokemonModalSource).toContain('onCancel={handleAddDialogCancel}');
    expect(addPokemonModalSource).toContain('onClose={handleAddDialogClose}');
    expect(addPokemonModalSource).toContain('requestCloseAddModal');
    expect(manageMovesModalSource).toContain('useModalDialog');
    expect(manageMovesModalSource).toContain(
      'onCancel={handleMovesDialogCancel}',
    );
    expect(manageMovesModalSource).toContain(
      'onClose={handleMovesDialogClose}',
    );
    expect(manageMovesModalSource).toContain('requestCloseMovesModal');
    expect(evolutionModalSource).toContain('useModalDialog');
    expect(evolutionModalSource).toContain('busy: evolveBusy');
    expect(evolutionModalSource).toContain(
      'onCancel={handleEvolveDialogCancel}',
    );
    expect(evolutionModalSource).toContain('onClose={handleEvolveDialogClose}');
    expect(evolutionModalSource).toContain('requestCloseEvolveModal');
  });

  it('migrates PlayerArenaView history dialog onto React open state and useModalDialog', () => {
    expect(playerArenaControllerSource).toContain('useModalDialog');
    expect(playerArenaControllerSource).toContain('openHistoryDialog');
    expect(battlefieldHudSource).toContain('onClick={openHistoryDialog}');
    expect(playerArenaViewSource).toContain('onCancel={handleHistoryCancel}');
    expect(playerArenaViewSource).toContain('onClose={handleHistoryClose}');
    expect(playerArenaViewSource).toContain('requestCloseHistory');
  });
});

describe('PlayerSummarySheet status popover focus restoration & aria-controls', () => {
  const sampleSpecies: PokemonSpecies = {
    id: 'pikachu',
    dexNumber: 25,
    name: 'Pikachu',
    types: ['Electric'],
    baseHp: 4,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 2, max: 5 },
      vitality: { min: 1, max: 4 },
      special: { min: 2, max: 5 },
      insight: { min: 2, max: 5 },
    },
    abilities: ['static'],
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    heightM: 0.4,
    weightKg: 6.0,
    learnset: [],
    evolutionInfoIt: '',
    descriptionIt: '',
  };

  const samplePokemon: PokemonInstance = {
    instanceId: 'pk-1',
    speciesId: 'pikachu',
    nickname: 'Pikachu',
    rank: 'starter',
    abilityId: 'static',
    nature: 'hardy',
    currentHp: 6,
    currentWill: 5,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 2,
      insight: 2,
    },
    socialAttributes: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    skills: {},
    knownMoveIds: [],
    statuses: [],
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
  };

  const sampleData: GameData = {
    pokedex: [sampleSpecies],
    speciesMap: { pikachu: sampleSpecies },
    moves: [],
    movesMap: {},
    abilities: [],
    abilitiesMap: {},
    items: [],
    itemsMap: {},
    typeChart: {} as GameData['typeChart'],
  };

  it('omits aria-controls on the add-status trigger button while collapsed', () => {
    const derived = calculateDerivedStats(
      samplePokemon,
      sampleSpecies,
      'tabletop',
    );
    const html = renderToStaticMarkup(
      <PlayerSummarySheet
        data={sampleData}
        pokemon={samplePokemon}
        species={sampleSpecies}
        derived={derived}
        skillLimit={2}
        physicalAttrs={[]}
        socialAttrs={[]}
        skillGroups={[]}
        onSendToArena={vi.fn()}
        onEdit={vi.fn()}
        onApplyStatus={vi.fn()}
      />,
    );

    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('aria-controls=');
  });

  it('wires addStatusTriggerRef focus return and conditional aria-controls in PlayerSummarySheet', () => {
    expect(playerSummarySheetSource).toContain('addStatusTriggerRef');
    expect(playerSummarySheetSource).toContain(
      'addStatusTriggerRef.current?.focus()',
    );
    expect(playerSummarySheetSource).toContain(
      'aria-controls={statusPopoverOpen ? statusPopoverId : undefined}',
    );
    expect(playerSummarySheetSource).toContain('closeStatusPopover(true)');
  });
});
