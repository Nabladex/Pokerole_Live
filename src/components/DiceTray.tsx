import { Check, Sparkles, X } from 'lucide-react';
import { D6SuccessIcon } from './icons';

interface DiceTrayProps {
  dice: number[];
  mode?: 'standard' | 'chance';
  label?: string;
}

export function DiceTray({ dice, mode = 'standard', label }: DiceTrayProps) {
  if (dice.length === 0) {
    return (
      <div className="pr-panel-inset px-3 py-2 text-xs text-[var(--pr-text-muted)]">
        {label ? `${label}: ` : ''}Nessun dado tirato (0 d6)
      </div>
    );
  }

  const hits =
    mode === 'chance'
      ? dice.filter((d) => d === 6).length
      : dice.filter((d) => d >= 4).length;

  const badgeToneVar =
    mode === 'chance'
      ? hits > 0
        ? 'var(--pr-accent-gold)'
        : 'var(--pr-text-subtle)'
      : hits > 0
        ? 'var(--pr-accent-emerald)'
        : 'var(--pr-text-subtle)';

  return (
    <div className="pr-panel-inset space-y-2 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--pr-text)]">
          <D6SuccessIcon
            size={15}
            className="shrink-0"
          />
          {label ?? 'Risultato d6'}
        </span>
        <span
          className="font-mono-num inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold"
          style={{
            color: hits > 0 ? badgeToneVar : 'var(--pr-text-muted)',
            borderColor:
              hits > 0
                ? `color-mix(in oklab, ${badgeToneVar} 48%, var(--pr-border))`
                : 'var(--pr-border)',
            backgroundColor:
              hits > 0
                ? `color-mix(in oklab, ${badgeToneVar} 14%, var(--pr-surface))`
                : 'var(--pr-surface-alt)',
          }}
        >
          <span className="font-medium text-[var(--pr-text-muted)]">
            {dice.length} d6 →
          </span>
          <span>
            {mode === 'chance'
              ? hits > 0
                ? 'Attivato (6)'
                : 'Non attivato'
              : `${hits} ${hits === 1 ? 'successo' : 'successi'}`}
          </span>
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {dice.map((face, idx) => {
          const isSuccess = mode === 'chance' ? face === 6 : face >= 4;
          const isSix = face === 6;
          const toneVar =
            mode === 'chance' || (isSuccess && isSix)
              ? 'var(--pr-accent-gold)'
              : 'var(--pr-accent-emerald)';

          return (
            <div
              key={`${idx}-${face}`}
              className="dice-face font-mono-num inline-flex min-w-[2.5rem] items-center justify-center gap-1 rounded-md border px-2 py-1 text-sm font-bold"
              style={
                isSuccess
                  ? {
                      borderColor: `color-mix(in oklab, ${toneVar} 58%, var(--pr-border))`,
                      backgroundColor: `color-mix(in oklab, ${toneVar} ${isSix ? '18%' : '14%'}, var(--pr-surface))`,
                      color: toneVar,
                    }
                  : {
                      borderColor: 'var(--pr-border)',
                      backgroundColor: 'var(--pr-surface)',
                      color: 'var(--pr-text-muted)',
                    }
              }
              title={
                isSuccess && isSix
                  ? `Dado ${idx + 1}: ${face} (successo critico)`
                  : `Dado ${idx + 1}: ${face}`
              }
            >
              <span>{face}</span>
              {isSuccess ? (
                mode === 'chance' || isSix ? (
                  <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                ) : (
                  <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                )
              ) : (
                <X
                  className="h-2.5 w-2.5 shrink-0 text-[var(--pr-text-subtle)]"
                  aria-hidden="true"
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
