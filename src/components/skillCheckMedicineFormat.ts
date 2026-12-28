import type { TranslationKey, TranslationParams } from '../i18n';
import type { PokemonInstance } from '../types';

export type MedicineTranslateFn = (
  key: TranslationKey,
  params?: TranslationParams,
) => string;

export interface MedicineRollSummaryInput {
  dicePool: number;
  successes: number;
  difficulty: number;
  succeeded: boolean;
  painPenalty?: number;
  confusionPenalty?: number;
}

export interface MedicineTreatmentFeedbackInput {
  ok: boolean;
  mode: 'lethal' | 'status' | 'hp';
  target: Pick<
    PokemonInstance,
    'nickname' | 'currentHp' | 'lethalDamage' | 'statuses' | 'healLockedUntilNextDay'
  >;
  targetMaxHp: number;
  successes: number;
  consumedItemId?: string;
  consumedItemLabel?: string;
  inventoryQty?: number;
  allowMasterOverride?: boolean;
  isReviveItem?: boolean;
  isFullReviveItem?: boolean;
}

export function formatMedicineRollSummary(
  roll: MedicineRollSummaryInput,
  t: MedicineTranslateFn,
): string {
  const penaltyNotes: string[] = [];
  if ((roll.painPenalty ?? 0) > 0) {
    penaltyNotes.push(
      t('skillCheck.medicine.rollPenaltyPain', { count: roll.painPenalty ?? 0 }),
    );
  }
  if ((roll.confusionPenalty ?? 0) > 0) {
    penaltyNotes.push(
      t('skillCheck.medicine.rollPenaltyConfusion', {
        count: roll.confusionPenalty ?? 0,
      }),
    );
  }
  const penalties =
    penaltyNotes.length > 0 ? ` [${penaltyNotes.join(', ')}]` : '';
  return t(
    roll.succeeded
      ? 'skillCheck.medicine.rollSummarySuccess'
      : 'skillCheck.medicine.rollSummaryFail',
    {
      pool: roll.dicePool,
      difficulty: roll.difficulty,
      penalties,
      successes: roll.successes,
    },
  );
}

export function formatMedicineTreatmentFeedback(
  input: MedicineTreatmentFeedbackInput,
  t: MedicineTranslateFn,
): string {
  const name = input.target.nickname;
  const allowOverride = Boolean(input.allowMasterOverride);
  const successes = Number.isFinite(input.successes)
    ? Math.max(0, Math.floor(input.successes))
    : 0;
  const effectiveSuccesses = Math.max(1, successes);
  const hasHealLock = Boolean(input.target.healLockedUntilNextDay);
  const consumedId = input.consumedItemId;
  const isRevive =
    Boolean(input.isReviveItem) ||
    Boolean(input.isFullReviveItem) ||
    Boolean(consumedId && /revitalizz|revive/i.test(consumedId));
  const isFullRevive =
    Boolean(input.isFullReviveItem) ||
    Boolean(consumedId && /(?:revitalizzante-max|max-revive)/i.test(consumedId));

  if (input.ok) {
    const override =
      hasHealLock && allowOverride
        ? t('skillCheck.medicine.overrideHealLockSuffix')
        : '';
    if (input.mode === 'lethal') {
      const prev = input.target.lethalDamage ?? 0;
      const healed = Math.min(prev, effectiveSuccesses);
      const nextLethal = prev - healed;
      const stabilized =
        nextLethal > 0 ? t('skillCheck.medicine.lethalStabilizedSuffix') : '';
      return t('skillCheck.medicine.appliedLethal', {
        name,
        healed,
        stabilized,
        override,
      });
    }
    if (input.mode === 'status') {
      return t('skillCheck.medicine.appliedStatus', { name });
    }
    const missingHp = Math.max(0, input.targetMaxHp - input.target.currentHp);
    const hpGain = isFullRevive
      ? missingHp
      : isRevive
        ? Math.min(missingHp, 1)
        : Math.min(missingHp, effectiveSuccesses * 2);
    return t('skillCheck.medicine.appliedHp', {
      name,
      hp: hpGain,
      override,
    });
  }

  if (
    consumedId &&
    !allowOverride &&
    input.inventoryQty !== undefined &&
    (!Number.isFinite(input.inventoryQty) || input.inventoryQty <= 0)
  ) {
    return t('skillCheck.medicine.errorMissingItem', {
      item: input.consumedItemLabel || consumedId,
    });
  }
  if (successes <= 0 && !allowOverride) {
    return t('skillCheck.medicine.errorInsufficientSuccesses');
  }
  if (input.mode === 'lethal') {
    if ((input.target.lethalDamage ?? 0) <= 0) {
      return t('skillCheck.medicine.errorNoLethal', { name });
    }
    if (hasHealLock && !allowOverride) {
      return t('skillCheck.medicine.errorHealLockedLethal', { name });
    }
  } else if (input.mode === 'status') {
    if ((input.target.statuses ?? []).length === 0) {
      return t('skillCheck.medicine.errorNoStatus', { name });
    }
  } else {
    if (input.target.currentHp <= 0 && !isRevive) {
      return t('skillCheck.medicine.errorNeedsRevive', { name });
    }
    if (hasHealLock && !allowOverride) {
      return t('skillCheck.medicine.errorHealLockedHp', { name });
    }
    if (input.target.currentHp >= input.targetMaxHp) {
      return t('skillCheck.medicine.errorAlreadyFullHp', { name });
    }
  }
  return t('skillCheck.medicine.errorTreatmentFailed', { name });
}
