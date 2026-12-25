import { useEffect, useId, useRef } from 'react';
import { Database, HardDrive, ShieldCheck, Sparkles, X } from 'lucide-react';
import { PokeballIcon } from './icons';

interface PrivacyDialogProps {
  open: boolean;
  onClose: () => void;
}

export function PrivacyDialog({ open, onClose }: PrivacyDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="pr-dialog max-h-[90dvh] w-[min(95vw,36rem)] overflow-hidden p-0"
    >
      <div className="flex max-h-[90dvh] flex-col">
        <div
          className="h-[3px] w-full shrink-0"
          style={{
            background:
              'linear-gradient(90deg, var(--pr-accent-crimson) 0%, var(--pr-accent-gold) 52%, var(--pr-accent-sky) 100%)',
          }}
        />
        <div className="pr-sheet-header px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
              style={{
                borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 42%, transparent)',
                backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 12%, transparent)',
                color: 'var(--pr-accent-crimson-text)',
              }}
            >
              <PokeballIcon size={20} />
            </div>
            <div className="min-w-0">
              <h2
                id={titleId}
                className="font-display truncate text-base font-bold text-[var(--pr-text)]"
              >
                Privacy &amp; Trasparenza
              </h2>
              <p className="font-mono-num text-[11px] font-medium text-[var(--pr-text-muted)]">
                Pokérole 3.0 • beta-1.0.S
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi informativa privacy"
            className="pr-btn-ghost h-8 w-8 shrink-0 p-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs leading-relaxed text-[var(--pr-text-muted)]">
          <section className="pr-panel-inset p-3.5">
            <h3 className="font-display mb-1 flex items-center gap-1.5 text-sm font-bold text-[var(--pr-text)]">
              <HardDrive
                className="h-4 w-4 shrink-0"
                style={{ color: 'var(--pr-accent-emerald)' }}
                aria-hidden="true"
              />
              <span>Modalità Locale</span>
            </h3>
            <p>
              Tutti i dati di squadra, Allenatore, Pokédex e Diario restano
              esclusivamente nel{' '}
              <code
                className="font-mono-num rounded px-1 py-0.5 text-[11px] font-semibold"
                style={{
                  backgroundColor: 'color-mix(in oklab, var(--pr-accent-emerald) 14%, transparent)',
                  color: 'var(--pr-accent-emerald)',
                }}
              >
                localStorage
              </code>{' '}
              del tuo browser. Non è richiesto alcun account, non sono presenti
              pubblicità né cookie di tracciamento.
            </p>
          </section>

          <section className="pr-panel-inset p-3.5">
            <h3 className="font-display mb-1 flex items-center gap-1.5 text-sm font-bold text-[var(--pr-text)]">
              <Database
                className="h-4 w-4 shrink-0"
                style={{ color: 'var(--pr-accent-sky)' }}
                aria-hidden="true"
              />
              <span>Stanze Live (Firebase Firestore)</span>
            </h3>
            <p>
              Entrando o creando una Stanza Live, solo i dati di gioco della
              stanza (nomi Allenatore, squadre, Arena, Diario, Gare e Snapshot)
              vengono sincronizzati su Google Firebase Firestore sotto il codice
              stanza scelto. Ti consigliamo di non inserire dati personali
              sensibili nelle note o nel Diario.
            </p>
          </section>

          <section className="pr-panel-inset p-3.5">
            <h3 className="font-display mb-1 flex items-center gap-1.5 text-sm font-bold text-[var(--pr-text)]">
              <ShieldCheck
                className="h-4 w-4 shrink-0"
                style={{ color: 'var(--pr-accent-gold)' }}
                aria-hidden="true"
              />
              <span>Controllo dei dati</span>
            </h3>
            <p>
              Puoi esportare in qualsiasi momento un backup completo in formato
              JSON oppure cancellare tutti i dati salvati sul dispositivo tramite
              il menu <strong className="text-[var(--pr-text)]">Dati → Reset Sessione</strong>{' '}
              nella barra superiore.
            </p>
          </section>

          <section
            className="rounded-[var(--pr-radius-panel)] border p-3.5 text-[var(--pr-text)]"
            style={{
              borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 42%, transparent)',
              backgroundColor: 'color-mix(in oklab, var(--pr-accent-gold) 10%, transparent)',
            }}
          >
            <h3
              className="font-display mb-1 flex items-center gap-1.5 text-sm font-bold"
              style={{ color: 'var(--pr-accent-gold)' }}
            >
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Nota Fan-Made</span>
            </h3>
            <p className="text-[var(--pr-text)]/90">
              Pokérole Live è un progetto amatoriale gratuito e non affiliato a
              Nintendo, Creatures, GAME FREAK, The Pokémon Company o agli autori
              ufficiali di Pokérole.
            </p>
          </section>
        </div>

        <div className="flex justify-end border-t border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="pr-btn-secondary px-3 py-1.5 text-xs"
          >
            Chiudi
          </button>
        </div>
      </div>
    </dialog>
  );
}
