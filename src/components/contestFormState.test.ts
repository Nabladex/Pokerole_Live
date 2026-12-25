import { describe, expect, it } from 'vitest';
import {
  buildContestAppealScopeKey,
  createDefaultAppealFormFields,
  createDefaultIntroBonusFields,
  createScopedAppealState,
  createScopedIntroState,
  resolveScopedAppealState,
  resolveScopedIntroState,
  updateScopedAppealState,
  updateScopedIntroState,
} from './contestFormState';

describe('contestFormState scoped appeal & intro helpers', () => {
  it('builds appeal scope keys from activeContestId and activeParticipant.id', () => {
    expect(buildContestAppealScopeKey('contest-1', 'p-1')).toBe('contest-1:p-1');
    expect(buildContestAppealScopeKey('contest-1', null)).toBe('contest-1:');
    expect(buildContestAppealScopeKey('contest-1', undefined)).toBe('contest-1:');
    expect(buildContestAppealScopeKey('', undefined)).toBe(':');
  });

  it('preserves all appeal fields (including out-of-moveset search selection) within the same turn', () => {
    const scopeKey = buildContestAppealScopeKey('contest-1', 'p-1');
    const state = createScopedAppealState(scopeKey, {
      selectedMoveId: 'dazzling-gleam',
      overrideCategory: 'cute',
      jamTargetId: 'p-2',
      appealBonusDice: 2,
      appealBonusDraft: '3',
      moveSearch: 'gleam',
      moveCategoryFilter: 'beauty',
      showAllMovesSearch: true,
    });

    expect(resolveScopedAppealState(state, scopeKey)).toEqual({
      selectedMoveId: 'dazzling-gleam',
      overrideCategory: 'cute',
      jamTargetId: 'p-2',
      appealBonusDice: 2,
      appealBonusDraft: '3',
      moveSearch: 'gleam',
      moveCategoryFilter: 'beauty',
      showAllMovesSearch: true,
    });
  });

  it('resets all appeal fields to defaults when activeParticipant.id changes', () => {
    const p1Scope = buildContestAppealScopeKey('contest-1', 'p-1');
    const p2Scope = buildContestAppealScopeKey('contest-1', 'p-2');
    const staleState = createScopedAppealState(p1Scope, {
      selectedMoveId: 'flamethrower',
      overrideCategory: 'cool',
      jamTargetId: 'p-2',
      appealBonusDice: 3,
      appealBonusDraft: '3',
      moveSearch: 'flame',
      moveCategoryFilter: 'cool',
      showAllMovesSearch: true,
    });

    expect(resolveScopedAppealState(staleState, p2Scope)).toEqual(
      createDefaultAppealFormFields(),
    );
  });

  it('resets all appeal fields when activeContestId changes or activeParticipant becomes null', () => {
    const c1Scope = buildContestAppealScopeKey('contest-1', 'p-1');
    const c2Scope = buildContestAppealScopeKey('contest-2', 'p-1');
    const noParticipantScope = buildContestAppealScopeKey('contest-1', null);
    const staleState = createScopedAppealState(c1Scope, {
      selectedMoveId: 'ice-beam',
      overrideCategory: 'beauty',
      jamTargetId: 'p-2',
      appealBonusDice: -1,
      appealBonusDraft: '-1',
      moveSearch: 'ice',
      moveCategoryFilter: 'beauty',
      showAllMovesSearch: true,
    });

    expect(resolveScopedAppealState(staleState, c2Scope)).toEqual(
      createDefaultAppealFormFields(),
    );
    expect(resolveScopedAppealState(staleState, noParticipantScope)).toEqual(
      createDefaultAppealFormFields(),
    );
  });

  it('discards stale appeal fields when updating under a new scopeKey', () => {
    const p1Scope = buildContestAppealScopeKey('contest-1', 'p-1');
    const p2Scope = buildContestAppealScopeKey('contest-1', 'p-2');
    const p1State = createScopedAppealState(p1Scope, {
      selectedMoveId: 'thunderbolt',
      overrideCategory: 'cool',
      jamTargetId: 'p-2',
      appealBonusDice: 2,
      appealBonusDraft: '2',
      moveSearch: 'thunder',
      moveCategoryFilter: 'cool',
      showAllMovesSearch: true,
    });

    // Updating a single field on p-2's turn must NOT carry over p-1's stale values
    const next = updateScopedAppealState(p1State, p2Scope, (prev) => ({
      ...prev,
      selectedMoveId: 'surf',
    }));

    expect(next).toEqual({
      scopeKey: p2Scope,
      ...createDefaultAppealFormFields(),
      selectedMoveId: 'surf',
    });

    // Subsequent updates within p-2's same turn preserve p-2's selected move
    const updatedSameTurn = updateScopedAppealState(next, p2Scope, (prev) => ({
      ...prev,
      showAllMovesSearch: true,
      moveSearch: 'beam',
    }));

    expect(updatedSameTurn).toEqual({
      scopeKey: p2Scope,
      ...createDefaultAppealFormFields(),
      selectedMoveId: 'surf',
      showAllMovesSearch: true,
      moveSearch: 'beam',
    });
  });

  it('preserves intro bonuses within the same activeContestId and resets on contest change', () => {
    const c1Intro = createScopedIntroState('contest-1', {
      bonusById: { 'p-1': 2 },
      draftById: { 'p-2': '4' },
    });

    expect(resolveScopedIntroState(c1Intro, 'contest-1')).toEqual({
      bonusById: { 'p-1': 2 },
      draftById: { 'p-2': '4' },
    });

    expect(resolveScopedIntroState(c1Intro, 'contest-2')).toEqual(
      createDefaultIntroBonusFields(),
    );
    expect(resolveScopedIntroState(c1Intro, '')).toEqual(
      createDefaultIntroBonusFields(),
    );
  });

  it('discards stale intro bonuses when updating under a new activeContestId', () => {
    const c1Intro = createScopedIntroState('contest-1', {
      bonusById: { 'p-1': 3 },
      draftById: { 'p-1': '3' },
    });

    const c2Intro = updateScopedIntroState(c1Intro, 'contest-2', (prev) => ({
      ...prev,
      draftById: { ...prev.draftById, 'p-1': '1' },
    }));

    expect(c2Intro).toEqual({
      contestId: 'contest-2',
      bonusById: {},
      draftById: { 'p-1': '1' },
    });
  });
});
