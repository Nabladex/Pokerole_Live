import type { ContestCategory } from '../types';

export interface AppealFormFields {
  selectedMoveId: string;
  overrideCategory: ContestCategory | '';
  jamTargetId: string;
  appealBonusDice: number;
  appealBonusDraft: string | null;
  moveSearch: string;
  moveCategoryFilter: ContestCategory | 'all';
  showAllMovesSearch: boolean;
}

export interface ScopedAppealFormState extends AppealFormFields {
  scopeKey: string;
}

export interface IntroBonusFields {
  bonusById: Record<string, number>;
  draftById: Record<string, string>;
}

export interface ScopedIntroBonusState extends IntroBonusFields {
  contestId: string;
}

export function buildContestAppealScopeKey(
  activeContestId: string,
  activeParticipantId?: string | null,
): string {
  return `${activeContestId}:${activeParticipantId ?? ''}`;
}

export function createDefaultAppealFormFields(): AppealFormFields {
  return {
    selectedMoveId: '',
    overrideCategory: '',
    jamTargetId: '',
    appealBonusDice: 0,
    appealBonusDraft: null,
    moveSearch: '',
    moveCategoryFilter: 'all',
    showAllMovesSearch: false,
  };
}

export function createScopedAppealState(
  scopeKey: string,
  overrides?: Partial<AppealFormFields>,
): ScopedAppealFormState {
  return {
    scopeKey,
    ...createDefaultAppealFormFields(),
    ...overrides,
  };
}

export function resolveScopedAppealState(
  state: ScopedAppealFormState,
  currentScopeKey: string,
): AppealFormFields {
  if (state.scopeKey !== currentScopeKey) {
    return createDefaultAppealFormFields();
  }
  return {
    selectedMoveId: state.selectedMoveId,
    overrideCategory: state.overrideCategory,
    jamTargetId: state.jamTargetId,
    appealBonusDice: state.appealBonusDice,
    appealBonusDraft: state.appealBonusDraft,
    moveSearch: state.moveSearch,
    moveCategoryFilter: state.moveCategoryFilter,
    showAllMovesSearch: state.showAllMovesSearch,
  };
}

export function updateScopedAppealState(
  prev: ScopedAppealFormState,
  currentScopeKey: string,
  updater: (current: AppealFormFields) => AppealFormFields,
): ScopedAppealFormState {
  const base = resolveScopedAppealState(prev, currentScopeKey);
  return {
    scopeKey: currentScopeKey,
    ...updater(base),
  };
}

export function createDefaultIntroBonusFields(): IntroBonusFields {
  return {
    bonusById: {},
    draftById: {},
  };
}

export function createScopedIntroState(
  contestId: string,
  overrides?: Partial<IntroBonusFields>,
): ScopedIntroBonusState {
  return {
    contestId,
    ...createDefaultIntroBonusFields(),
    ...overrides,
  };
}

export function resolveScopedIntroState(
  state: ScopedIntroBonusState,
  currentContestId: string,
): IntroBonusFields {
  if (state.contestId !== currentContestId) {
    return createDefaultIntroBonusFields();
  }
  return {
    bonusById: state.bonusById,
    draftById: state.draftById,
  };
}

export function updateScopedIntroState(
  prev: ScopedIntroBonusState,
  currentContestId: string,
  updater: (current: IntroBonusFields) => IntroBonusFields,
): ScopedIntroBonusState {
  const base = resolveScopedIntroState(prev, currentContestId);
  return {
    contestId: currentContestId,
    ...updater(base),
  };
}
