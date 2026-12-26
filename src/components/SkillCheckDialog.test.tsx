import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import appSource from '../App.tsx?raw';

vi.mock('../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useGameStore')>();
  const bound = Object.assign(
    <T,>(
      selector?: (state: ReturnType<typeof actual.useGameStore.getState>) => T,
    ) => {
      const state = actual.useGameStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useGameStore,
  );
  return { ...actual, useGameStore: bound };
});

import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type { ExtendedCheckState, MasterSkillCheckRequest } from '../types';
import {
  SkillCheckDialog,
  computePrefillTokenUpdate,
  resolvePrefillSelection,
} from './SkillCheckDialog';

function getSelectedOptionValue(html: string, selectId: string): string | null {
  const selectRe = new RegExp(
    `<select[^>]*id="${selectId}"[^>]*>([\\s\\S]*?)<\\/select>`,
  );
  const selectMatch = html.match(selectRe);
  if (!selectMatch) return null;
  const optionMatch = selectMatch[1].match(
    /<option[^>]*value="([^"]+)"[^>]*selected(?:="")?[^>]*>/,
  );
  return optionMatch ? optionMatch[1] : null;
}

function isAttachToExtendedChecked(html: string): boolean | null {
  const labelMatch = html.match(
    /<input[^>]*type="checkbox"[^>]*><span>Somma questo tiro alla Prova Estesa attiva<\/span>/,
  );
  if (!labelMatch) return null;
  return /\bchecked(?:="")?/.test(labelMatch[0]);
}

const activeExtendedCheck: ExtendedCheckState = {
  id: 'ext-1',
  title: 'Scalare la scogliera',
  description: 'Raggiungi la cima prima della tempesta.',
  targetSuccesses: 6,
  currentSuccesses: 1,
  currentRound: 1,
  maxRounds: 4,
  suggestedAttribute: 'strength',
  suggestedSkill: 'athletic',
  status: 'active',
  contributions: [],
  createdAt: 1000,
};

const initialGameState = useGameStore.getState();

describe('SkillCheckDialog prefill and token transitions', () => {
  beforeEach(() => {
    useGameStore.setState(initialGameState, true);
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      playerId: 'player-1',
      roomDoc: null,
      isOnline: true,
      hasHydratedRemoteSelf: false,
      errorMessage: null,
    });
  });

  it('prefills configured attribute and skill on mount for Extended Check and checks attachToExtended', () => {
    useGameStore.setState({ extendedCheck: activeExtendedCheck });

    const html = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: null,
        initialMode: 'extended',
        extendedPrefillToken: 1,
        prefillAttribute: 'strength',
        prefillSkill: 'athletic',
      }),
    );

    expect(getSelectedOptionValue(html, 'check-attr')).toBe('strength');
    expect(getSelectedOptionValue(html, 'check-skill')).toBe('athletic');
    expect(isAttachToExtendedChecked(html)).toBe(true);
  });

  it('prefills configured attribute and skill on mount for map hotspot in standard mode without checking attachToExtended', () => {
    useGameStore.setState({ extendedCheck: activeExtendedCheck });

    const html = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: null,
        initialMode: 'standard',
        extendedPrefillToken: 1,
        prefillAttribute: 'strength',
        prefillSkill: 'athletic',
      }),
    );

    expect(getSelectedOptionValue(html, 'check-attr')).toBe('strength');
    expect(getSelectedOptionValue(html, 'check-skill')).toBe('athletic');
    expect(isAttachToExtendedChecked(html)).toBe(false);
  });

  it('uses default insight and alert values on manual open mount', () => {
    useGameStore.setState({ extendedCheck: activeExtendedCheck });

    const html = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: null,
        initialMode: 'standard',
        extendedPrefillToken: 1,
      }),
    );

    expect(getSelectedOptionValue(html, 'check-attr')).toBe('insight');
    expect(getSelectedOptionValue(html, 'check-skill')).toBe('alert');
    expect(isAttachToExtendedChecked(html)).toBe(false);
  });

  it('normalizes casing/whitespace and falls back to defaults for invalid or actor-incompatible keys', () => {
    expect(resolvePrefillSelection('  STRENGTH  ', '  ATHLETIC ')).toEqual({
      trainerAttr: 'strength',
      trainerSkill: 'athletic',
      pokemonAttr: 'strength',
      pokemonSkill: 'athletic',
    });

    expect(resolvePrefillSelection('invalid-attr', 'invalid-skill')).toEqual({
      trainerAttr: 'insight',
      trainerSkill: 'alert',
      pokemonAttr: 'vitality',
      pokemonSkill: 'athletic',
    });

    // Pokemon-only attribute ('special') and Trainer-only skill ('medicine')
    expect(resolvePrefillSelection('special', 'medicine')).toEqual({
      trainerAttr: 'insight',
      trainerSkill: 'medicine',
      pokemonAttr: 'special',
      pokemonSkill: 'athletic',
    });

    const html = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: null,
        initialMode: 'standard',
        extendedPrefillToken: 1,
        prefillAttribute: '  not_real  ',
        prefillSkill: '  also_not_real ',
      }),
    );

    expect(getSelectedOptionValue(html, 'check-attr')).toBe('insight');
    expect(getSelectedOptionValue(html, 'check-skill')).toBe('alert');
  });

  it('gives masterRequest precedence over prefillAttribute and prefillSkill on mount', () => {
    const masterRequest: MasterSkillCheckRequest = {
      id: 'req-1',
      kind: 'skill_check',
      targetPlayerIds: ['player-1'],
      subject: 'trainer',
      attribute: 'dexterity',
      skill: 'stealth',
      modifier: 1,
      reason: 'Muoviti senza fare rumore',
      completedBy: [],
      createdAt: 2000,
    };

    const html = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: null,
        masterRequest,
        masterRequestPending: true,
        initialMode: 'standard',
        extendedPrefillToken: 1,
        prefillAttribute: 'strength',
        prefillSkill: 'athletic',
      }),
    );

    expect(getSelectedOptionValue(html, 'check-attr')).toBe('dexterity');
    expect(getSelectedOptionValue(html, 'check-skill')).toBe('stealth');
  });

  it('computes in-place token transitions across extended, hotspot, manual, invalid, and masterRequest states', () => {
    // Extended Check open
    expect(
      computePrefillTokenUpdate({
        initialMode: 'extended',
        hasMasterRequest: false,
        prefillAttribute: ' Strength ',
        prefillSkill: ' Athletic ',
      }),
    ).toEqual({
      dialogView: 'skill',
      checkMode: 'standard',
      attachToExtended: true,
      clearExtendedFeedback: true,
      selection: {
        trainerAttr: 'strength',
        trainerSkill: 'athletic',
        pokemonAttr: 'strength',
        pokemonSkill: 'athletic',
      },
    });

    // Map hotspot open in standard mode disables attachToExtended and applies hotspot prefill
    expect(
      computePrefillTokenUpdate({
        initialMode: 'standard',
        hasMasterRequest: false,
        prefillAttribute: 'clever',
        prefillSkill: 'medicine',
      }),
    ).toEqual({
      dialogView: 'skill',
      checkMode: 'standard',
      attachToExtended: false,
      clearExtendedFeedback: false,
      selection: {
        trainerAttr: 'clever',
        trainerSkill: 'medicine',
        pokemonAttr: 'clever',
        pokemonSkill: 'athletic',
      },
    });

    // Manual open resets to default values
    expect(
      computePrefillTokenUpdate({
        initialMode: 'standard',
        hasMasterRequest: false,
      }),
    ).toEqual({
      dialogView: 'skill',
      checkMode: 'standard',
      attachToExtended: false,
      clearExtendedFeedback: false,
      selection: {
        trainerAttr: 'insight',
        trainerSkill: 'alert',
        pokemonAttr: 'vitality',
        pokemonSkill: 'athletic',
      },
    });

    // Invalid prefill falls back cleanly
    expect(
      computePrefillTokenUpdate({
        initialMode: 'extended',
        hasMasterRequest: false,
        prefillAttribute: 'bogus',
        prefillSkill: 'bogus',
      }),
    ).toEqual({
      dialogView: 'skill',
      checkMode: 'standard',
      attachToExtended: true,
      clearExtendedFeedback: true,
      selection: {
        trainerAttr: 'insight',
        trainerSkill: 'alert',
        pokemonAttr: 'vitality',
        pokemonSkill: 'athletic',
      },
    });

    // Active masterRequest prevents token prefill from overwriting request fields
    expect(
      computePrefillTokenUpdate({
        initialMode: 'standard',
        hasMasterRequest: true,
        prefillAttribute: 'strength',
        prefillSkill: 'athletic',
      }),
    ).toEqual({
      dialogView: 'skill',
      checkMode: 'standard',
      attachToExtended: false,
      clearExtendedFeedback: false,
      selection: null,
    });
  });

  it('increments extendedDialogToken on all non-request open paths in App.tsx while preserving lazy mounting', () => {
    const tokenIncrements =
      appSource.match(/setExtendedDialogToken\(\(t\)\s*=>\s*t\s*\+\s*1\)/g) ??
      [];
    expect(tokenIncrements.length).toBeGreaterThanOrEqual(3);
    expect(appSource).toMatch(/const\s+SkillCheckDialog\s*=\s*lazy\(/);
    expect(appSource).toMatch(
      /\{\(manualSkillCheckOpen\s*\|\|\s*skillRequestOpen\s*\|\|\s*extendedDialogOpen\)\s*&&\s*\(\s*<Suspense/,
    );
  });
});
