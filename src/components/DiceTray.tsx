import { Sparkles } from 'lucide-react';
import { useI18n } from '../i18n';
import { getLocalizedSubtreeLangProps } from '../i18n/unlocalizedLang';
import { D6SuccessIcon } from './icons';

interface DiceTrayProps {
  dice: number[];
  mode?: 'standard' | 'chance';
  label?: string;
}

export function DiceTray({ dice, mode = 'standard', label }: DiceTrayProps) {
  const { lang, t } = useI18n();
  const localizedLangProps = getLocalizedSubtreeLangProps(lang);

  if (dice.length === 0) {
    return (
      <div
        {...localizedLangProps}
        className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-2 text-xs text-[var(--pr-text-muted)]"
      >
        {label ? t('dice.emptyLabeled', { label }) : t('dice.empty')}
      </div>
    );
  }

  const hits =
    mode === 'chance'
      ? dice.filter((d) => d === 6).length
      : dice.filter((d) => d >= 4).length;

  const isHitTone = hits > 0;
  const thresholdLabel =
    mode === 'chance' ? t('dice.thresholdChance') : t('dice.thresholdStandard');

  return (
    <div
      {...localizedLangProps}
      className="pr-paper-surface overflow-hidden rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-1.5 text-xs">
        <span className="font-display inline-flex items-center gap-1.5 font-bold uppercase tracking-wide text-[var(--pr-text)]">
          <D6SuccessIcon size={15} className="shrink-0 text-[var(--pr-pokedex-red)]" />
          <span>{label ?? t('dice.defaultTitle')}</span>
        </span>
        <span className="rounded border border-[var(--pr-border)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)]">
          {thresholdLabel}
        </span>
      </div>

      <div className="space-y-2 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-mono-num text-[11px] font-semibold text-[var(--pr-text-muted)]">
            {t('dice.pool', { count: dice.length })}
          </span>
          <span
            className="font-mono-num inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-extrabold"
            style={
              isHitTone
                ? {
                    backgroundColor:
                      mode === 'chance'
                        ? 'var(--pr-pokedex-gold)'
                        : 'var(--pr-status-healthy)',
                    color: mode === 'chance' ? '#1C1C1B' : 'var(--pr-on-emerald)',
                  }
                : {
                    backgroundColor: 'var(--pr-surface-alt)',
                    color: 'var(--pr-text-muted)',
                    border: '1px solid var(--pr-border)',
                  }
            }
          >
            {mode === 'chance'
              ? hits > 0
                ? t('dice.chanceTriggered')
                : t('dice.chanceNotTriggered')
              : hits === 1
                ? t('dice.successOne', { count: hits })
                : t('dice.successMany', { count: hits })}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {dice.map((face, idx) => {
            const isSuccess = mode === 'chance' ? face === 6 : face >= 4;
            const isSix = face === 6;

            return (
              <div
                key={`${idx}-${face}`}
                className="dice-face font-mono-num inline-flex h-9 min-w-9 items-center justify-center gap-0.5 rounded-lg border px-2 text-sm font-extrabold shadow-2xs"
                style={
                  isSuccess
                    ? {
                        backgroundColor:
                          mode === 'chance'
                            ? '#D99B26'
                            : 'var(--pr-status-healthy)',
                        borderColor: isSix
                          ? '#D99B26'
                          : mode === 'chance'
                            ? '#A67213'
                            : '#154D2E',
                        color: mode === 'chance' ? '#1C1C1B' : 'var(--pr-on-emerald)',
                        boxShadow: isSix ? '0 0 0 1px #D99B26' : undefined,
                      }
                    : {
                        backgroundColor: 'var(--pr-surface-alt)',
                        borderColor: 'var(--pr-border)',
                        color: 'var(--pr-text-muted)',
                      }
                }
                title={
                  isSuccess && isSix
                    ? t('dice.dieCriticalTitle', { index: idx + 1, face })
                    : t('dice.dieTitle', { index: idx + 1, face })
                }
              >
                <span>{face}</span>
                {isSuccess && isSix && (
                  <Sparkles className="h-3 w-3 shrink-0 text-[#F9EAC7]" aria-hidden="true" />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
